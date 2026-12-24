"""Import public GitHub repositories into isolated local scan sessions."""
import asyncio
from contextlib import AsyncExitStack
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
from uuid import uuid4

from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field


GITHUB_CLONE_TIMEOUT_SECONDS = 600


class GitHubImport(BaseModel):
    url: str = Field(min_length=1, max_length=300)


def canonical_url(value):
    match = re.fullmatch(r"https://github\.com/([A-Za-z0-9][A-Za-z0-9-]*)/([A-Za-z0-9_.-]+?)(?:\.git)?/?", value.strip())
    if not match or match[2] in (".", ".."):
        raise ValueError("Use https://github.com/owner/repository")
    return f"https://github.com/{match[1]}/{match[2]}.git"


def clone_public(url, destination):
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")}
    env.update(GIT_TERMINAL_PROMPT="0", GIT_CONFIG_NOSYSTEM="1",
               GIT_CONFIG_GLOBAL=os.devnull, GIT_LFS_SKIP_SMUDGE="1")
    process = None
    try:
        process = subprocess.Popen(
            ["git", "-c", "credential.helper=", "-c", "http.followRedirects=false",
             "-c", "core.hooksPath=" + os.devnull, "-c", "protocol.allow=never",
             "-c", "protocol.https.allow=always", "clone", "--no-checkout",
             "--", url, str(destination)],
            env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL, start_new_session=os.name != "nt",
        )
        try:
            process.wait(timeout=GITHUB_CLONE_TIMEOUT_SECONDS)
        except subprocess.TimeoutExpired:
            if os.name == "nt":
                # Git for Windows starts git-remote-https and index-pack children.
                # Kill the tree while its parent is still alive.
                subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"],
                               stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                               stderr=subprocess.DEVNULL, check=False)
            else:
                os.killpg(process.pid, signal.SIGKILL)
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
            raise ValueError("GitHub download timed out after 600 seconds") from None
        if process.returncode != 0:
            raise ValueError("Could not download the public GitHub repository")
    except (OSError, subprocess.SubprocessError, ValueError) as exc:
        # This directory is a newly allocated UUID child owned by this operation.
        if destination.exists():
            shutil.rmtree(destination, ignore_errors=True)
        raise ValueError(str(exc) if isinstance(exc, ValueError) else
                         "Could not download the public GitHub repository") from None


SESSION_NAME = re.compile(r"[0-9a-f]{32}")
UNLOCKED_GRACE_SECONDS = 1800  # a session without a lock file may still be cloning (clone limit is 600 s)


def _force_remove(function, path, _info):
    """Git marks pack files read-only; Windows refuses to delete them until the flag is cleared."""
    os.chmod(path, 0o700)
    function(path)


def remove_stale_sessions(cache_root, now=None):
    """Delete GitHub session folders that no running GIRA service still uses.

    The cache root is shared by every backend on this machine. A live session holds the lock on
    `<session>/scans.sqlite3.lock` (storage.database_owner) for as long as its service runs, so a
    folder whose lock can be taken belongs to a stopped service: its /github/<session> mount is gone
    and the clone can never be reached again. Folders without a lock file are only removed after a
    grace period, because another service may still be cloning into them. Returns the removed names.
    """
    from backend.storage import database_owner
    import time
    root = Path(cache_root)
    if not root.is_dir():
        return []
    now = time.time() if now is None else now
    removed = []
    for folder in sorted(root.iterdir()):
        if not folder.is_dir() or not SESSION_NAME.fullmatch(folder.name):
            continue  # never touch anything GIRA did not create
        lock = folder / "scans.sqlite3.lock"
        if lock.exists():
            try:
                with database_owner(folder / "scans.sqlite3"):
                    pass  # the lock was free: no service owns this session any more
            except (RuntimeError, OSError):
                continue  # a running service still owns it
        elif now - folder.stat().st_mtime < UNLOCKED_GRACE_SECONDS:
            continue
        try:
            shutil.rmtree(folder, onexc=_force_remove)
        except TypeError:  # Python < 3.12
            shutil.rmtree(folder, onerror=_force_remove)
        except OSError:
            continue
        removed.append(folder.name)
    return removed


def install_github_routes(app, token, cache_root, config, factory, pilot_model=None):
    # Clones of earlier, stopped services are unreachable; without this they piled up (1.5 GB seen).
    remove_stale_sessions(cache_root)
    sessions = AsyncExitStack()
    import_lock = asyncio.Lock()
    original_lifespan = app.router.lifespan_context

    from contextlib import asynccontextmanager
    @asynccontextmanager
    async def lifespan(application):
        async with original_lifespan(application), sessions:
            yield
    app.router.lifespan_context = lifespan

    def error(code, message, status):
        return JSONResponse(status_code=status, content={"error": {
            "code": code, "message": message, "request_id": str(uuid4()),
            "retryable": code != "GITHUB_URL_INVALID", "details": {}}})

    @app.post("/api/v1/github/repositories")
    async def import_repository(body: GitHubImport):
        try:
            url = canonical_url(body.url)
        except ValueError as exc:
            return error("GITHUB_URL_INVALID", str(exc), 422)
        if import_lock.locked():
            return error("SCAN_BUSY", "A GitHub import is already running", 409)
        async with import_lock:
            await asyncio.to_thread(remove_stale_sessions, cache_root)
            session = uuid4().hex
            root = Path(cache_root) / session
            root.mkdir(parents=True)
            repository = root / "repository"
            try:
                await asyncio.to_thread(clone_public, url, repository)
                # In a thread: loading the app for the clone must not stop the event loop from answering others.
                child = await asyncio.to_thread(factory, repository, token, root / "scans.sqlite3", config, pilot_model,
                                                github=False)
                await sessions.enter_async_context(child.router.lifespan_context(child))
            except ValueError as exc:
                return error("GITHUB_IMPORT_FAILED", str(exc), 422)
            app.mount(f"/github/{session}", child)
            return {"session_id": session, "source_url": url}
