from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from backend.scan_history import scan


def git(repo: Path, *args: str) -> str:
    result = subprocess.run(
        ["git", "-C", str(repo), *args],
        check=True, capture_output=True, text=True,
    )
    return result.stdout.strip()


class ScanHistoryTests(unittest.TestCase):
    def setUp(self) -> None:
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.repo = Path(temporary.name)
        git(self.repo, "init", "-b", "main")
        git(self.repo, "config", "--local", "core.autocrlf", "false")
        self.author("An", "an@example.test")

        (self.repo / "sample.py").write_text(
            "value = 1\nprint(value)\n", encoding="utf-8", newline="\n"
        )
        (self.repo / "notes.txt").write_text(
            "demo\n", encoding="utf-8", newline="\n"
        )
        git(self.repo, "add", "sample.py", "notes.txt")
        git(self.repo, "commit", "-m", "add sample")

        self.author("Binh", "binh@example.test")
        (self.repo / "sample.py").write_text(
            "value = 2\nprint(value)\n", encoding="utf-8", newline="\n"
        )
        git(self.repo, "add", "sample.py")
        git(self.repo, "commit", "-m", "change value")

        self.author("An", "an@example.test")
        (self.repo / "sample.py").write_text(
            "value = 2\nprint(value)\nprint('done')\n",
            encoding="utf-8", newline="\n",
        )
        git(self.repo, "add", "sample.py")
        git(self.repo, "commit", "-m", "add output")

    def author(self, name: str, email: str) -> None:
        git(self.repo, "config", "--local", "user.name", name)
        git(self.repo, "config", "--local", "user.email", email)

    def test_metrics_from_three_commits(self) -> None:
        result = scan(self.repo, "HEAD")
        self.assertEqual(result["revision"], git(self.repo, "rev-parse", "HEAD"))
        self.assertEqual(result["warnings"], [])
        self.assertEqual(result["files"], [{
            "path": "sample.py",
            "added_lines": 4,
            "deleted_lines": 1,
            "churn": 5,
            "touching_commits": 3,
            "contributor_count": 2,
        }])

    def test_rename_counts_current_path_only(self) -> None:
        git(self.repo, "mv", "sample.py", "renamed.py")
        git(self.repo, "commit", "-m", "rename sample")
        result = scan(self.repo, "HEAD")
        self.assertEqual(result["files"], [{
            "path": "renamed.py", "added_lines": 3, "deleted_lines": 0,
            "churn": 3, "touching_commits": 1, "contributor_count": 1,
        }])

    def test_unicode_space_and_tab_paths(self) -> None:
        names = ["file with space.py", "tiếng Việt.py", "tab\tfile.py"]
        # Windows forbids tabs in filenames; retain space and Unicode coverage there.
        if sys.platform == "win32":
            names.pop()
        for name in names:
            (self.repo / name).write_text("x = 1\n", encoding="utf-8", newline="\n")
        git(self.repo, "add", ".")
        git(self.repo, "commit", "-m", "special paths")
        files = {item["path"]: item for item in scan(self.repo, "HEAD")["files"]}
        for name in names:
            self.assertEqual(files[name]["added_lines"], 1)
            self.assertEqual(files[name]["touching_commits"], 1)

    def test_invalid_revision_exits_without_json(self) -> None:
        script = Path(__file__).resolve().parents[1] / "scan_history.py"
        result = subprocess.run(
            [sys.executable, str(script), str(self.repo), "khong-co-commit"],
            capture_output=True, text=True,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, "")
        self.assertIn("Git:", result.stderr)


if __name__ == "__main__":
    unittest.main()
