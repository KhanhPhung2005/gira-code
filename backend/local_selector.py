import asyncio
from contextlib import AsyncExitStack, asynccontextmanager
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from uuid import uuid4
import zipfile

from fastapi import Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

MAX_ZIP_BYTES = 200 * 1024 * 1024


class LocalRepoRequest(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    path: str = Field(min_length=1, max_length=4096)


def _pick_folder_dialog() -> str:
    script = (
        "import tkinter as tk; from tkinter import filedialog; "
        "r = tk.Tk(); r.withdraw(); r.attributes('-topmost', True); "
        "p = filedialog.askdirectory(title='Select GIRA Git Repository Folder'); "
        "r.destroy(); print(p or '')"
    )
    proc = subprocess.run([sys.executable, "-c", script], capture_output=True, text=True, timeout=120)
    return (proc.stdout or "").strip()


def _extract_zip_safely(zip_path: Path, extract_dir: Path) -> Path:
    root_resolved = extract_dir.resolve()
    with zipfile.ZipFile(zip_path, "r") as zf:
        for info in zf.infolist():
            member_path = (extract_dir / info.filename).resolve()
            if not member_path.is_relative_to(root_resolved):
                raise ValueError(f"Unsafe zip entry path: {info.filename}")
        zf.extractall(extract_dir)

    if (extract_dir / ".git").exists():
        return extract_dir
    for child in extract_dir.iterdir():
        if child.is_dir() and (child / ".git").exists():
            return child
    raise FileNotFoundError("No .git folder found inside the uploaded .zip archive.")


def install_local_selector_routes(app, token, config, factory, pilot_model=None):
    sessions = AsyncExitStack()
    lock = asyncio.Lock()
    temp_dirs: list[Path] = []
    original_lifespan = app.router.lifespan_context

    @asynccontextmanager
    async def lifespan(application):
        try:
            async with original_lifespan(application), sessions:
                yield
        finally:
            for d in temp_dirs:
                shutil.rmtree(d, ignore_errors=True)

    app.router.lifespan_context = lifespan

    def error(code: str, message: str, status: int):
        return JSONResponse(status_code=status, content={"error": {
            "code": code, "message": message, "request_id": str(uuid4()),
            "retryable": True, "details": {},
        }})

    @app.post("/api/v1/local/browse-folder")
    async def browse_folder():
        try:
            selected = await asyncio.to_thread(_pick_folder_dialog)
        except Exception as exc:
            return error("FOLDER_DIALOG_FAILED", f"Unable to open folder dialog: {exc}", 500)
        if not selected:
            return {"cancelled": True, "path": None}
        return {"cancelled": False, "path": str(Path(selected).resolve())}

    @app.post("/api/v1/local/repositories")
    async def select_local_repository(body: LocalRepoRequest):
        target = Path(body.path.strip()).expanduser()
        if not target.exists() or not target.is_dir():
            return error("LOCAL_PATH_NOT_FOUND", f"Folder does not exist: {target}", 422)
        if not (target / ".git").exists():
            return error("NOT_A_GIT_REPOSITORY", f"Selected folder is not a Git repository (.git not found): {target}", 422)
        async with lock:
            temp_root = Path(tempfile.mkdtemp(prefix="gira-local-"))
            temp_dirs.append(temp_root)
            session = uuid4().hex
            child = factory(target.resolve(), token, temp_root / "scans.sqlite3", config, pilot_model, github=False)
            await sessions.enter_async_context(child.router.lifespan_context(child))
            app.mount(f"/local/{session}", child)
            return {"session_id": session, "root_path": str(target.resolve())}

    @app.post("/api/v1/local/upload-zip")
    async def upload_zip_repository(request: Request):
        temp_root = Path(tempfile.mkdtemp(prefix="gira-zip-"))
        zip_path = temp_root / "repo.zip"
        extract_dir = temp_root / "extracted"
        extract_dir.mkdir(parents=True, exist_ok=True)
        total = 0
        try:
            with zip_path.open("wb") as out:
                async for chunk in request.stream():
                    total += len(chunk)
                    if total > MAX_ZIP_BYTES:
                        shutil.rmtree(temp_root, ignore_errors=True)
                        return error("ZIP_TOO_LARGE", "Uploaded .zip exceeds 200 MB limit.", 413)
                    out.write(chunk)
            if total == 0:
                shutil.rmtree(temp_root, ignore_errors=True)
                return error("EMPTY_ZIP", "Uploaded .zip file is empty.", 422)
            repo_root = await asyncio.to_thread(_extract_zip_safely, zip_path, extract_dir)
            zip_path.unlink(missing_ok=True)
        except zipfile.BadZipFile:
            shutil.rmtree(temp_root, ignore_errors=True)
            return error("INVALID_ZIP_FILE", "The uploaded file is not a valid .zip archive.", 422)
        except FileNotFoundError as exc:
            shutil.rmtree(temp_root, ignore_errors=True)
            return error("NOT_A_GIT_REPOSITORY", str(exc), 422)
        except ValueError as exc:
            shutil.rmtree(temp_root, ignore_errors=True)
            return error("UNSAFE_ZIP_FILE", str(exc), 422)

        async with lock:
            temp_dirs.append(temp_root)
            session = uuid4().hex
            child = factory(repo_root.resolve(), token, temp_root / "scans.sqlite3", config, pilot_model, github=False)
            await sessions.enter_async_context(child.router.lifespan_context(child))
            app.mount(f"/local/{session}", child)
            return {"session_id": session, "root_path": str(repo_root.resolve())}
