"""Churn must not depend on how the working tree was checked out (Git for Windows: autocrlf=true)."""
import os
import subprocess

from backend import extraction
from backend.extraction import extract
from backend.sprint2_contracts import ExtractionConfig


def git(repo, *args, date=None):
    env = dict(os.environ)
    if date:
        env.update(GIT_AUTHOR_DATE=date, GIT_COMMITTER_DATE=date)
    return subprocess.check_output(["git", "-C", str(repo), *args], env=env).decode().strip()


def test_crlf_checkout_does_not_inflate_churn(tmp_path, monkeypatch):
    repo = tmp_path / "repo"
    repo.mkdir()
    git(repo, "init", "-b", "main")
    for key, value in (("core.autocrlf", "false"), ("commit.gpgsign", "false"), ("user.name", "T"),
                       ("user.email", "t@example.test")):
        git(repo, "config", "--local", key, value)
    (repo / "pkg").mkdir()
    lines = [f"x{i} = {i}\n" for i in range(200)]
    (repo / "pkg" / "a.py").write_text("".join(lines), encoding="utf-8", newline="\n")
    git(repo, "add", ".")
    git(repo, "commit", "-m", "add", date="2026-01-01T00:00:00Z")
    lines[10] = "x10 = 'changed'\n"
    (repo / "pkg" / "a.py").write_text("".join(lines), encoding="utf-8", newline="\n")
    git(repo, "commit", "-am", "edit one line", date="2026-01-02T00:00:00Z")
    sha = git(repo, "rev-parse", "HEAD")
    # Re-checkout the way Git for Windows does by default: CRLF in the working tree, clean index.
    git(repo, "config", "--local", "core.autocrlf", "true")
    (repo / "pkg" / "a.py").unlink()
    git(repo, "checkout", "--", "pkg/a.py")
    assert b"\r\n" in (repo / "pkg" / "a.py").read_bytes()
    # Make the index entry non-racy (as in any clone older than a second), so Git trusts its stat data.
    os.utime(repo / "pkg" / "a.py", (1577836800, 1577836800))
    git(repo, "update-index", "--really-refresh")
    # Git for Windows keeps autocrlf=true in its *system* config, which GIRA deliberately ignores.
    git(repo, "config", "--local", "--unset", "core.autocrlf")
    assert git(repo, "status", "--porcelain") == ""

    original = extraction._git_env

    def env():
        values = original()
        values.update(GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="safe.directory", GIT_CONFIG_VALUE_0=str(repo.resolve()))
        return values
    monkeypatch.setattr(extraction, "_git_env", env)
    result = extract(repo, sha, ExtractionConfig())
    row = next(f for f in result.files if f.path == "pkg/a.py")
    assert (row.added_lines, row.deleted_lines) == (201, 1)  # 200 added + 1 edit, never a 200-line rewrite
