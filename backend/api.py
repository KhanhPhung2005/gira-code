"""Loopback Sprint 1 prototype. No ML, no disk persistence."""
import argparse
import os
import secrets
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import BackgroundTasks, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from backend.api_contracts import ScanRequest, ScanAccepted, ScanReused, ScanStatus, ScanResult, Health, ReportWarning
from backend.scan_history import git, scan


DEFAULT_REPOSITORY_ID = UUID("5f1c2b1a-7c3e-4a5b-9d10-0a1b2c3d4e5f")


def report_warning(code, path=None):
    messages = {
        "DIRTY_WORKING_TREE": "Only the pinned commit is analyzed; uncommitted changes are excluded.",
        "BINARY_DIFF": "Binary diff cannot be counted as line changes.",
        "NON_UTF8_PATH": "A non-UTF-8 path was skipped.",
        "NUMSTAT_UNREADABLE": "A Git numstat record could not be read.",
    }
    return ReportWarning(code=code, severity="warning", scope="file" if path else "report",
                         message=messages.get(code, "A Git history warning was reported."), file_path=path)


def create_app(repository: Path, token: str, runner=scan, repository_id=DEFAULT_REPOSITORY_ID):
    if not token or not token.isascii() or any(ord(char) < 33 or ord(char) > 126 for char in token):
        raise ValueError("GIRA_SESSION_TOKEN must contain visible ASCII characters without spaces. Generate a new token and update the extension.")
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    jobs = {}
    repo = repository.resolve()

    def error(code, message, status, request_id=None):
        return JSONResponse(status_code=status, content={"error": {
            "code": code, "message": message, "request_id": request_id or str(uuid4()),
            "retryable": False, "details": {}}})

    @app.middleware("http")
    async def authorize(request: Request, call_next):
        if os.environ.get("GIRA_SERVE_WEB") == "1" and not (
            request.url.path.startswith("/api/")
            or request.url.path.startswith("/local/")
            or request.url.path.startswith("/github/")
        ):
            return await call_next(request)
        authorization = request.headers.get("authorization", "")
        if not authorization.isascii() or not secrets.compare_digest(authorization, f"Bearer {token}"):
            return error("TOKEN_INVALID", "A valid session bearer token is required.", 401)
        return await call_next(request)

    @app.exception_handler(RequestValidationError)
    async def validation(request, exc):
        return error("VALIDATION_ERROR", "The request does not match the contract.", 422)

    @app.exception_handler(HTTPException)
    async def http_error(request, exc):
        return error("HTTP_ERROR", "The route or method is not available.", exc.status_code)

    @app.get("/api/v1/health", response_model=Health)
    def health():
        return Health(status="ready", api_version="v1", engine_mode="git-metrics-prototype")

    @app.get("/api/v1/repository")
    def repository_info():
        """Authenticated binding discovery for the thin extension (Sprint 2)."""
        try:
            root = git(repo, "rev-parse", "--show-toplevel").decode("utf-8").strip()
            dirty = bool(git(repo, "status", "--porcelain"))
        except (subprocess.CalledProcessError, OSError, UnicodeError):
            return error("WORKSPACE_NOT_GIT", "The workspace is not a Git repository.", 422)
        return {"repository_id": str(repository_id), "root_path": str(Path(root).resolve()),
                "warnings": [report_warning("DIRTY_WORKING_TREE").model_dump()] if dirty else []}

    def work(scan_id):
        job = jobs[scan_id]
        job["status"] = ScanStatus(scan_id=scan_id, status="running", phase="collecting_git_metrics",
                                   processed_files=0, started_at=datetime.now(timezone.utc), warnings=job["warnings"])
        try:
            metrics = runner(repo, job["sha"])
            result = ScanResult(result_schema_version="git-report-s1-v1", feature_schema_version="file-git-v1-draft",
                                scan_id=scan_id, repository_id=repository_id, revision=job["request"].revision,
                                full_commit_hash=job["sha"], files=metrics["files"],
                                warnings=job["warnings"] + [report_warning(w["code"], w.get("path")) for w in metrics["warnings"]])
            job["result"] = result
            job["status"] = job["status"].model_copy(update=dict(status="completed", phase="completed",
                progress_percent=100, processed_files=len(result.files), total_files=len(result.files), warnings=result.warnings))
        except Exception:
            from backend.api_contracts import ScanFailure
            job["status"] = job["status"].model_copy(update=dict(status="failed", error=ScanFailure(
                code="WORKER_FAILED", message="The scan could not be completed.", retryable=False)))

    @app.post("/api/v1/scans")
    def submit(body: ScanRequest, background: BackgroundTasks):
        if (body.repository_id, body.model_id, body.configuration_id) != (repository_id, "git-metrics-only", "python-mvp-v1"):
            return error("VALIDATION_ERROR", "Unsupported repository, model or configuration ID.", 422)
        try:
            git(repo, "rev-parse", "--show-toplevel")
        except (subprocess.CalledProcessError, OSError):
            return error("WORKSPACE_NOT_GIT", "The workspace is not a Git repository.", 422)
        try:
            sha = git(repo, "rev-parse", "--verify", "--end-of-options", f"{body.revision}^{{commit}}").decode("ascii").strip()
            dirty = bool(git(repo, "status", "--porcelain"))
        except subprocess.CalledProcessError:
            return error("REVISION_INVALID", "The requested Git revision does not exist.", 422)
        warnings = [report_warning("DIRTY_WORKING_TREE")] if dirty else []
        if body.reuse_completed:
            for sid, job in list(jobs.items()):
                if (job["sha"] == sha and job["status"].status == "completed"
                        and job["warnings"] == warnings):
                    return ScanReused(scan_id=sid, status="completed", reused=True, full_commit_hash=sha,
                                      status_url=f"/api/v1/scans/{sid}", result_url=f"/api/v1/scans/{sid}/result")
        sid = uuid4()
        jobs[sid] = dict(sha=sha, request=body, warnings=warnings,
                        status=ScanStatus(scan_id=sid, status="accepted", processed_files=0, warnings=warnings))
        background.add_task(work, sid)
        return JSONResponse(status_code=202, content=ScanAccepted(scan_id=sid, status="accepted", reused=False,
            full_commit_hash=sha, status_url=f"/api/v1/scans/{sid}").model_dump(mode="json"))

    def find(scan_id):
        from uuid import UUID
        try:
            return jobs.get(UUID(scan_id))
        except ValueError:
            return None

    @app.get("/api/v1/scans/{scan_id}", response_model=ScanStatus)
    def status(scan_id: str):
        job = find(scan_id)
        return job["status"] if job else error("SCAN_NOT_FOUND", "The scan ID does not exist in this session.", 404)

    @app.get("/api/v1/scans/{scan_id}/result", response_model=ScanResult)
    def result(scan_id: str):
        job = find(scan_id)
        if not job:
            return error("SCAN_NOT_FOUND", "The scan ID does not exist in this session.", 404)
        if job["status"].status != "completed":
            return error("RESULT_NOT_READY", "The scan has no completed result.", 409)
        return job["result"]

    return app


def main():
    import uvicorn
    parser = argparse.ArgumentParser()
    parser.add_argument("--repository", type=Path, required=True)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--repository-id", type=UUID, default=DEFAULT_REPOSITORY_ID)
    args = parser.parse_args()
    uvicorn.run(create_app(args.repository, os.environ.get("GIRA_SESSION_TOKEN", ""), repository_id=args.repository_id), host="127.0.0.1", port=args.port)


if __name__ == "__main__":
    main()
