from pathlib import Path
import json
import os
import re
import subprocess
import sys

SCHEMA_VERSION = "git-metrics-demo-2"
RENAME_THRESHOLD = "-M50%"
_NUMSTAT = re.compile(r"^(\d+|-)\t(\d+|-)\t(.*)$", re.DOTALL)
_REGULAR_FILE_MODES = (b"100644", b"100755")  # skips symlinks (120000) and submodules (160000)
_PASS_ENV = ("PATH", "SYSTEMROOT", "SYSTEMDRIVE", "TEMP", "TMP", "HOME", "USERPROFILE")


def _git_env() -> dict[str, str]:
    """Minimal environment: no user/system Git config, no prompts, no optional locks."""
    env = {key: os.environ[key] for key in _PASS_ENV if key in os.environ}
    env.update({
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_TERMINAL_PROMPT": "0",
        "GIT_OPTIONAL_LOCKS": "0",
        "LC_ALL": "C",
    })
    return env


def git(repo: Path, *args: str) -> bytes:
    """Run a read-only Git command and return raw bytes (decoded explicitly as UTF-8 later)."""
    result = subprocess.run(
        [
            "git", "-C", str(repo),
            "-c", f"core.hooksPath={os.devnull}",
            "-c", "core.fsmonitor=false",
            "-c", "core.pager=cat",
            "-c", "core.quotePath=false",
            *args,
        ],
        stdin=subprocess.DEVNULL,  # see GitReader.run: never inherit the watched stdin pipe
        capture_output=True,
        check=True,
        env=_git_env(),
    )
    return result.stdout


def _warning(code: str, path: str | None = None, commit: str | None = None) -> dict:
    return {"code": code, "path": path, "commit": commit[:7] if commit else None}


def _current_python_files(repo: Path, full_sha: str, warnings: list[dict]) -> set[str]:
    """Regular .py files at the pinned commit. NUL-separated, so odd names stay intact."""
    tree = git(repo, "ls-tree", "-r", "-z", "--full-tree", full_sha)
    files: set[str] = set()
    for record in tree.split(b"\0"):
        if not record:
            continue
        meta, _, raw_path = record.partition(b"\t")
        mode = meta.split(b" ", 1)[0]
        if not raw_path.endswith(b".py") or mode not in _REGULAR_FILE_MODES:
            continue
        try:
            files.add(raw_path.decode("utf-8"))
        except UnicodeDecodeError:
            warnings.append(_warning("NON_UTF8_PATH"))
    return files


def scan(repo: Path, revision: str) -> dict:
    full_sha = git(
        repo, "rev-parse", "--verify", "--end-of-options",
        f"{revision}^{{commit}}",
    ).decode("ascii").strip()

    warnings: list[dict] = []
    current_files = _current_python_files(repo, full_sha, warnings)

    # One process for the whole history. NUL-separated records keep paths exact (spaces,
    # quotes, Unicode, newlines). Renames are followed so older history of a renamed file
    # is attributed to its current path instead of being lost or counted as a new file.
    log = git(
        repo, "log", full_sha, "--no-merges", "--numstat", "-z", RENAME_THRESHOLD,
        "--no-ext-diff", "--no-textconv", "--format=%x01%H%x1f%aE",
    ).decode("utf-8", "replace")
    tokens = log.split("\0")

    totals: dict[str, dict] = {}
    alias = {path: path for path in current_files}  # path in an older commit -> current path
    touched: set[str] = set()
    commit_sha = ""
    author_email = ""

    def close_commit() -> None:
        for target in touched:
            item = totals.setdefault(
                target, {"added": 0, "deleted": 0, "touching_commits": 0, "authors": set()}
            )
            item["touching_commits"] += 1
            if author_email:
                item["authors"].add(author_email.casefold())
        touched.clear()

    i = 0
    while i < len(tokens):
        token = tokens[i].lstrip("\n")
        i += 1
        if not token:
            continue
        if token.startswith("\x01"):
            close_commit()
            commit_sha, _, author_email = token[1:].partition("\x1f")
            continue
        match = _NUMSTAT.match(token)
        if not match:
            warnings.append(_warning("NUMSTAT_UNREADABLE", commit=commit_sha))
            continue
        added, deleted, path = match.groups()
        if path == "":  # rename record: the next two tokens are the old and the new path
            old_path, path = tokens[i], tokens[i + 1]
            i += 2
            if path in alias:
                alias[old_path] = alias[path]
        target = alias.get(path)
        if target is None:
            continue
        if not (added.isdecimal() and deleted.isdecimal()):
            warnings.append(_warning("BINARY_DIFF", path=target, commit=commit_sha))
            continue
        item = totals.setdefault(
            target, {"added": 0, "deleted": 0, "touching_commits": 0, "authors": set()}
        )
        item["added"] += int(added)
        item["deleted"] += int(deleted)
        touched.add(target)
    close_commit()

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
        "schema_version": SCHEMA_VERSION,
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
        message = error.stderr.decode("utf-8", "replace").strip()
        raise SystemExit(f"Lỗi Git: {message}") from None
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
