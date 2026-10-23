from pathlib import Path
import os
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

    def test_rename_preserves_prior_metrics(self) -> None:
        git(self.repo, "mv", "sample.py", "renamed.py")
        git(self.repo, "commit", "-m", "rename sample")
        result = scan(self.repo, "HEAD")
        self.assertEqual(result["files"], [{
            "path": "renamed.py", "added_lines": 4, "deleted_lines": 1,
            "churn": 5, "touching_commits": 4, "contributor_count": 2,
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


class ScanHistoryEdgeCaseTests(unittest.TestCase):
    """Regression tests for paths, renames, merges and unsafe revisions."""

    def setUp(self) -> None:
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.repo = Path(temporary.name)
        git(self.repo, "init", "-b", "main")
        git(self.repo, "config", "--local", "core.autocrlf", "false")
        git(self.repo, "config", "--local", "commit.gpgsign", "false")
        self.author("An", "an@example.test")

    def author(self, name: str, email: str) -> None:
        git(self.repo, "config", "--local", "user.name", name)
        git(self.repo, "config", "--local", "user.email", email)

    def write(self, name: str, text: str) -> None:
        (self.repo / name).write_text(text, encoding="utf-8", newline="\n")

    def commit(self, message: str) -> None:
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-m", message)

    def metrics(self) -> dict[str, dict]:
        return {item["path"]: item for item in scan(self.repo, "HEAD")["files"]}

    def test_unicode_and_space_paths_are_not_dropped(self) -> None:
        self.write("tên file.py", "x = 1\n")
        self.write("has space.py", "y = 1\n")
        self.commit("odd names")
        result = scan(self.repo, "HEAD")
        paths = {item["path"] for item in result["files"]}
        self.assertEqual(paths, {"tên file.py", "has space.py"})
        self.assertEqual(result["warnings"], [])

    def test_rename_keeps_history_and_does_not_inflate_churn(self) -> None:
        body = "".join(f"line_{n} = {n}\n" for n in range(40))
        self.write("old_name.py", body)
        self.commit("create")
        self.write("old_name.py", body + "extra = 1\n")
        self.commit("edit before rename")
        git(self.repo, "mv", "old_name.py", "new_name.py")
        self.commit("rename")
        self.write("new_name.py", body + "extra = 2\n")
        self.commit("edit after rename")

        item = self.metrics()["new_name.py"]
        self.assertNotIn("old_name.py", self.metrics())
        self.assertEqual(item["touching_commits"], 4)  # create, edit, rename, edit
        self.assertEqual(item["added_lines"], 42)  # 40 + 1 + 0 (pure rename) + 1
        self.assertEqual(item["deleted_lines"], 1)  # 'extra = 1' replaced in the last edit

    def test_merge_commits_are_ignored(self) -> None:
        self.write("a.py", "a = 1\n")
        self.commit("base")
        git(self.repo, "checkout", "-b", "feature")
        self.write("a.py", "a = 1\nb = 2\n")
        self.commit("feature change")
        git(self.repo, "checkout", "main")
        self.write("other.py", "o = 1\n")
        self.commit("main change")
        git(self.repo, "merge", "--no-ff", "-m", "merge feature", "feature")

        item = self.metrics()["a.py"]
        self.assertEqual(item["touching_commits"], 2)  # base + feature change, not the merge

    def test_binary_diff_is_reported_not_counted_as_zero(self) -> None:
        (self.repo / "blob.py").write_bytes(b"\x00\x01\x02binary")
        self.commit("binary python file")
        result = scan(self.repo, "HEAD")
        self.assertEqual(result["files"], [])
        self.assertEqual([w["code"] for w in result["warnings"]], ["BINARY_DIFF"])

    def test_symlink_is_not_treated_as_a_python_file(self) -> None:
        self.write("real.py", "x = 1\n")
        try:
            os.symlink("real.py", self.repo / "alias.py")
        except (OSError, NotImplementedError):
            self.skipTest("symlinks need privilege on Windows")
        self.commit("symlink")
        self.assertEqual(set(self.metrics()), {"real.py"})

    def test_option_like_revision_cannot_inject_git_options(self) -> None:
        self.write("a.py", "a = 1\n")
        self.commit("base")
        target = self.repo.parent / "should-not-exist"
        with self.assertRaises(subprocess.CalledProcessError):
            scan(self.repo, f"--output={target}")
        self.assertFalse(target.exists())


if __name__ == "__main__":
    unittest.main()
