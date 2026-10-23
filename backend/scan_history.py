from pathlib import Path
import json
import subprocess
import sys


def git(repo: Path, *args: str) -> str:
    result = subprocess.run(
        ["git", "-C", str(repo), *args],
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    )
    return result.stdout


def scan(repo: Path, revision: str) -> dict:
    full_sha = git(
        repo, "rev-parse", "--verify", "--end-of-options",
        f"{revision}^{{commit}}",
    ).strip()
    current_files = set(
        git(repo, "ls-tree", "-r", "--name-only", "-z", full_sha).split("\0")
    )
    history = git(
        repo, "log", "--no-merges", "--format=%H%x09%aE", full_sha
    ).splitlines()

    totals: dict[str, dict] = {}
    warnings: list[str] = []
    for entry in history:
        commit_sha, author_email = entry.split("\t", 1)
        numstat = git(
            repo, "show", "--numstat", "-z", "--format=", "--no-ext-diff",
            "--no-textconv", "--no-renames", commit_sha,
        )
        for row in filter(None, numstat.split("\0")):
            parts = row.split("\t", 2)
            if len(parts) != 3:
                warnings.append(f"Không đọc được numstat ở {commit_sha[:7]}")
                continue
            added, deleted, path = parts
            if path not in current_files or not path.endswith(".py"):
                continue
            if not (added.isdecimal() and deleted.isdecimal()):
                warnings.append(f"Diff không phải text: {path} ở {commit_sha[:7]}")
                continue

            item = totals.setdefault(
                path,
                {"added": 0, "deleted": 0, "touching_commits": 0,
                 "authors": set()},
            )
            item["added"] += int(added)
            item["deleted"] += int(deleted)
            item["touching_commits"] += 1
            if author_email:
                item["authors"].add(author_email.casefold())

    files = [
        {
            "path": path,
            "added_lines": item["added"],
            "deleted_lines": item["deleted"],
            "churn": item["added"] + item["deleted"],
            "touching_commits": item["touching_commits"],
            "contributor_count": len(item["authors"]),
        }
        for path, item in totals.items()
    ]
    files.sort(key=lambda item: (-item["churn"], item["path"]))
    return {
        "schema_version": "git-metrics-demo-1",
        "revision": full_sha,
        "files": files,
        "warnings": warnings,
    }


def main() -> None:
    if len(sys.argv) not in (2, 3):
        raise SystemExit("Dùng: python backend/scan_history.py <repo> [revision]")
    repo = Path(sys.argv[1]).resolve()
    if not repo.is_dir():
        raise SystemExit(f"Không thấy thư mục repo: {repo}")
    revision = sys.argv[2] if len(sys.argv) == 3 else "HEAD"
    try:
        result = scan(repo, revision)
    except subprocess.CalledProcessError as error:
        raise SystemExit(f"Lỗi Git: {error.stderr.strip()}") from None
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()