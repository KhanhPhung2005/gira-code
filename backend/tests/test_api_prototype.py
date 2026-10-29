import json
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import socket
import subprocess
import sys
import time
from uuid import UUID

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from backend.api import create_app
from backend.api_contracts import ScanRequest, ScanAccepted, ScanReused, ScanStatus, ScanResult, ApiErrorResponse, Health, FileFeatures, FunctionPage

FIXTURES = Path(__file__).parents[1] / "fixtures" / "api-v1"
def fixture(name):
    return json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))

def test_shared_fixtures():
    for path in FIXTURES.glob("*.json"):
        name = path.stem
        if name.startswith("design-only"):
            assert fixture(name)["implemented"] is False
            continue
        model = (FunctionPage if name.startswith("functions-") else ScanRequest if name == "request" else ScanAccepted if name == "accepted" else ScanReused if name == "reused" else
                 ScanStatus if name.startswith("status-") else ApiErrorResponse if name.startswith("error-") else Health if name == "health" else ScanResult)
        model.model_validate_json(path.read_text(encoding="utf-8"))

@pytest.mark.parametrize("change", [{"churn": 9}, {"added_lines": -1}, {"path": "../escape.py"}, {"path": "C:/escape.py"}, {"risk_score": 0.0}, {"functions": []}])
def test_invalid_features(change):
    with pytest.raises(ValidationError):
        FileFeatures.model_validate({**fixture("result-success")["files"][0], **change})

@pytest.fixture
def repository(tmp_path):
    def git(*args):
        return subprocess.check_output(["git", "-C", str(tmp_path), *args], text=True).strip()
    git("init")
    git("config", "core.autocrlf", "false")
    git("config", "commit.gpgsign", "false")
    git("config", "user.name", "Contract Test")
    git("config", "user.email", "test@example.test")
    (tmp_path / "sample.py").write_text("value = 1\nprint(value)\n", encoding="utf-8", newline="\n")
    git("add", ".")
    git("commit", "-m", "fixture")
    return tmp_path, git("rev-parse", "HEAD")

def assert_error(response, status, name):
    assert response.status_code == status
    body = response.json()
    UUID(body["error"]["request_id"])
    body["error"]["request_id"] = fixture(name)["error"]["request_id"]
    assert body == fixture(name)
    ApiErrorResponse.model_validate_json(response.content)


def assert_status_fixture(payload, name, scan_id):
    status = ScanStatus.model_validate_json(json.dumps(payload))
    assert status.scan_id == scan_id
    if status.started_at is not None:
        now = datetime.now(timezone.utc)
        assert now - timedelta(seconds=60) <= status.started_at <= now
    expected = fixture(name)
    normalized = {**payload, "scan_id": expected["scan_id"]}
    if payload["started_at"] is not None:
        normalized["started_at"] = expected["started_at"]
    assert normalized == expected


def exercise(client, sha):
    assert client.get("/api/v1/health").json() == fixture("health")
    assert_error(client.get("/api/v1/health", headers={"Authorization": "Bearer wrong"}), 401, "error-token")
    assert_error(client.post("/api/v1/scans", json={}), 422, "error-validation")
    assert_error(client.post("/api/v1/scans", json={**fixture("request"), "revision": "missing-revision"}), 422, "error-revision")
    response = client.post("/api/v1/scans", json=fixture("request"))
    assert response.status_code == 202
    accepted = ScanAccepted.model_validate_json(response.content)
    assert accepted.full_commit_hash == sha
    assert accepted.status_url == f"/api/v1/scans/{accepted.scan_id}"
    deadline = time.monotonic() + 15
    while True:
        response = client.get(accepted.status_url)
        assert response.status_code == 200
        status = ScanStatus.model_validate_json(response.content)
        assert status.scan_id == accepted.scan_id
        if status.status in ("completed", "failed"):
            break
        assert time.monotonic() < deadline
        time.sleep(.02)
    assert status.status == "completed"
    assert_status_fixture(response.json(), "status-completed", accepted.scan_id)
    assert status.started_at.tzinfo is not None
    assert status.progress_percent == 100
    response = client.get(accepted.status_url + "/result")
    assert response.status_code == 200
    result = response.json()
    ScanResult.model_validate_json(response.content)
    assert result["scan_id"] == str(accepted.scan_id)
    assert result["full_commit_hash"] == sha
    assert result["revision"] == "HEAD"
    result["scan_id"] = fixture("result-success")["scan_id"]
    result["full_commit_hash"] = fixture("result-success")["full_commit_hash"]
    assert result == fixture("result-success")
    assert status.processed_files == status.total_files == len(result["files"])
    assert_error(client.get("/api/v1/scans/unknown"), 404, "error-not-found")
    assert_error(client.get("/api/v1/scans/unknown/result"), 404, "error-not-found")


def test_routes(repository):
    repo, sha = repository
    with TestClient(create_app(repo, "test-token"), headers={"Authorization": "Bearer test-token"}) as client:
        exercise(client, sha)
    with TestClient(create_app(repo, "test-token")) as client:
        assert_error(client.get("/api/v1/health"), 401, "error-token")


def test_worker_failure(repository):
    repo, _ = repository
    def fail(*args):
        raise RuntimeError("must not leak")
    with TestClient(create_app(repo, "test-token", runner=fail), headers={"Authorization": "Bearer test-token"}) as client:
        url = client.post("/api/v1/scans", json=fixture("request")).json()["status_url"]
        status = client.get(url)
        ScanStatus.model_validate_json(status.content)
        assert status.json()["status"] == "failed"
        assert status.json()["error"] == fixture("status-failed")["error"]
        assert_error(client.get(url + "/result"), 409, "error-result")


def test_workspace_and_dirty(repository, tmp_path):
    repo, _ = repository
    empty = repo / "not-git"
    empty.mkdir()
    # A nested directory is still a Git workspace; use an independent directory.
    import tempfile
    with tempfile.TemporaryDirectory() as directory:
        with TestClient(create_app(Path(directory), "test-token"), headers={"Authorization": "Bearer test-token"}) as client:
            assert_error(client.post("/api/v1/scans", json=fixture("request")), 422, "error-workspace")
    (repo / "sample.py").write_text("dirty\n", encoding="utf-8")
    with TestClient(create_app(repo, "test-token"), headers={"Authorization": "Bearer test-token"}) as client:
        url = client.post("/api/v1/scans", json=fixture("request")).json()["status_url"]
        assert client.get(url).json()["warnings"] == fixture("warning-dirty")["warnings"]
        result = client.get(url + "/result").json()
        assert result["warnings"] == fixture("warning-dirty")["warnings"]
        assert result["files"] == fixture("result-success")["files"]


def test_http_process(repository):
    repo, sha = repository
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    process = subprocess.Popen([sys.executable, "-m", "backend.api", "--repository", str(repo), "--port", str(port)],
                               env={**os.environ, "GIRA_SESSION_TOKEN": "test-token"}, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    try:
        with httpx.Client(base_url=f"http://127.0.0.1:{port}", headers={"Authorization": "Bearer test-token"}, timeout=3) as client:
            deadline = time.monotonic() + 15
            while True:
                assert process.poll() is None, "Engine exited before readiness"
                try:
                    if client.get("/api/v1/health").status_code == 200:
                        break
                except httpx.TransportError:
                    pass
                assert time.monotonic() < deadline, "Engine readiness timeout"
                time.sleep(.05)
            exercise(client, sha)
            def submit_and_wait(body):
                accepted = client.post("/api/v1/scans", json=body)
                assert accepted.status_code == 202
                url = accepted.json()["status_url"]
                deadline = time.monotonic() + 15
                while True:
                    response = client.get(url)
                    ScanStatus.model_validate_json(response.content)
                    if response.json()["status"] in ("completed", "failed"):
                        return url, response.json()
                    assert time.monotonic() < deadline
                    time.sleep(.02)

            # Reuse must work even when the original request had reuse_completed=false.
            reused = client.post("/api/v1/scans", json={**fixture("request"), "reuse_completed": True})
            assert reused.status_code == 200
            ScanReused.model_validate_json(reused.content)
            assert reused.json()["full_commit_hash"] == sha
            assert client.get(reused.json()["result_url"]).status_code == 200
            (repo / "sample.py").write_text("uncommitted\n", encoding="utf-8")
            url, status = submit_and_wait(fixture("request"))
            assert status["warnings"] == fixture("warning-dirty")["warnings"]
            dirty = client.get(url + "/result").json()
            expected = fixture("warning-dirty")
            dirty["scan_id"] = expected["scan_id"]
            dirty["full_commit_hash"] = expected["full_commit_hash"]
            assert dirty == expected

            def git(*args):
                return subprocess.check_output(["git", "-C", str(repo), *args], text=True).strip()
            git("rm", "-f", "sample.py")
            git("commit", "-m", "empty Python tree")
            url, status = submit_and_wait(fixture("request"))
            assert status["status"] == "completed"
            empty = client.get(url + "/result").json()
            ScanResult.model_validate_json(json.dumps(empty))
            assert empty["full_commit_hash"] == git("rev-parse", "HEAD")
            assert status["processed_files"] == status["total_files"] == 0
            empty["scan_id"] = fixture("result-empty")["scan_id"]
            empty["full_commit_hash"] = fixture("result-empty")["full_commit_hash"]
            assert empty == fixture("result-empty")

            # Resolve still succeeds; real Git worker fails on a deliberately missing blob.
            blob = git("rev-parse", f"{sha}:sample.py")
            object_path = repo / ".git" / "objects" / blob[:2] / blob[2:]
            object_path.chmod(0o600)
            object_path.unlink()
            url, status = submit_and_wait({**fixture("request"), "revision": sha})
            assert status["status"] == "failed"
            assert status["error"] == fixture("status-failed")["error"]
            assert_error(client.get(url + "/result"), 409, "error-result")
            with httpx.Client(base_url=str(client.base_url), timeout=3) as anonymous:
                assert_error(anonymous.get("/api/v1/health"), 401, "error-token")
    finally:
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)
        process.stderr.close()

def test_http_running_then_failure(repository, tmp_path):
    """HTTP stays real; a gated worker stub makes running/409 deterministic."""
    repo, _ = repository
    gate = tmp_path / "release-worker"
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    script = '''
import sys, time
from pathlib import Path
import uvicorn
from backend.api import create_app
def worker(repo, sha):
    until = time.monotonic() + 20
    while not Path(sys.argv[2]).exists():
        if time.monotonic() > until:
            raise TimeoutError("test gate timeout")
        time.sleep(.02)
    raise RuntimeError("controlled worker failure")
uvicorn.run(create_app(Path(sys.argv[1]), "test-token", runner=worker), host="127.0.0.1", port=int(sys.argv[3]))
'''
    process = subprocess.Popen([sys.executable, "-c", script, str(repo), str(gate), str(port)],
                               stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    try:
        with httpx.Client(base_url=f"http://127.0.0.1:{port}", headers={"Authorization": "Bearer test-token"}, timeout=3) as client:
            deadline = time.monotonic() + 15
            while True:
                assert process.poll() is None
                try:
                    if client.get("/api/v1/health").status_code == 200:
                        break
                except httpx.TransportError:
                    pass
                assert time.monotonic() < deadline
                time.sleep(.05)
            response = client.post("/api/v1/scans", json=fixture("request"))
            assert response.status_code == 202
            accepted = ScanAccepted.model_validate_json(response.content)
            deadline = time.monotonic() + 5
            while True:
                response = client.get(accepted.status_url)
                status = ScanStatus.model_validate_json(response.content)
                if status.status == "running":
                    break
                assert status.status == "accepted"
                assert time.monotonic() < deadline
                time.sleep(.02)
            assert_status_fixture(response.json(), "status-running", accepted.scan_id)
            assert status.scan_id == accepted.scan_id
            assert status.started_at.tzinfo is not None
            assert status.progress_percent is None
            assert status.total_files is None
            assert status.processed_files == 0
            assert_error(client.get(accepted.status_url + "/result"), 409, "error-result")
            gate.touch()
            deadline = time.monotonic() + 5
            while True:
                response = client.get(accepted.status_url)
                status = ScanStatus.model_validate_json(response.content)
                if status.status == "failed":
                    break
                assert time.monotonic() < deadline
                time.sleep(.02)
            assert_status_fixture(response.json(), "status-failed", accepted.scan_id)
            assert status.error.model_dump(mode="json") == fixture("status-failed")["error"]
            assert_error(client.get(accepted.status_url + "/result"), 409, "error-result")
    finally:
        gate.touch()
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)
        process.stderr.close()


def test_schema_snapshots():
    models = [FileFeatures, ScanRequest, ScanAccepted, ScanReused, ScanStatus, ScanResult, ApiErrorResponse, Health]
    for model in models:
        name = "file-git-v1-draft" if model is FileFeatures else model.__name__ + "-v1"
        path = Path(__file__).parents[1] / "schemas" / (name + ".schema.json")
        assert json.loads(path.read_text(encoding="utf-8")) == model.model_json_schema()


def test_restart_loses_scan(repository):
    repo, _ = repository
    with TestClient(create_app(repo, "old-token"), headers={"Authorization": "Bearer old-token"}) as client:
        url = client.post("/api/v1/scans", json=fixture("request")).json()["status_url"]
    with TestClient(create_app(repo, "new-token"), headers={"Authorization": "Bearer new-token"}) as client:
        assert_error(client.get(url), 404, "error-not-found")
        assert_error(client.get(url + "/result"), 404, "error-not-found")
        assert_error(client.get("/api/v1/health", headers={"Authorization": "Bearer old-token"}), 401, "error-token")

@pytest.mark.parametrize("change", [
    {"started_at": "2026-10-23T03:00:00"},
    {"deadline_at": "2026-10-23T03:00:00"},
    {"processed_files": 2, "total_files": 1},
])
def test_invalid_status_fields(change):
    with pytest.raises(ValidationError):
        ScanStatus.model_validate_json(json.dumps({**fixture("status-running"), **change}))


def test_http_session_lifecycle(repository):
    """Real process restart, all endpoint token gates, and non-Git workspace."""
    from contextlib import contextmanager

    @contextmanager
    def engine(repo, token):
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        process = subprocess.Popen(
            [sys.executable, "-m", "backend.api", "--repository", str(repo), "--port", str(port)],
            env={**os.environ, "GIRA_SESSION_TOKEN": token},
            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        try:
            with httpx.Client(base_url=f"http://127.0.0.1:{port}",
                              headers={"Authorization": f"Bearer {token}"}, timeout=3) as client:
                deadline = time.monotonic() + 15
                while True:
                    assert process.poll() is None, "Engine exited before readiness"
                    try:
                        if client.get("/api/v1/health").status_code == 200:
                            break
                    except httpx.TransportError:
                        pass
                    assert time.monotonic() < deadline, "Engine readiness timeout"
                    time.sleep(.05)
                yield client
        finally:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=5)
            process.stderr.close()

    repo, sha = repository
    with engine(repo, "first-session") as client:
        response = client.post("/api/v1/scans", json=fixture("request"))
        assert response.status_code == 202
        accepted = ScanAccepted.model_validate_json(response.content)
        assert accepted.full_commit_hash == sha
        deadline = time.monotonic() + 15
        while True:
            response = client.get(accepted.status_url)
            assert response.status_code == 200
            status = ScanStatus.model_validate_json(response.content)
            assert status.scan_id == accepted.scan_id
            if status.status == "completed":
                break
            assert status.status in ("accepted", "running")
            assert time.monotonic() < deadline
            time.sleep(.02)
        assert client.get(accepted.status_url + "/result").status_code == 200

    with engine(repo, "second-session") as client:
        assert_error(client.get(accepted.status_url), 404, "error-not-found")
        assert_error(client.get(accepted.status_url + "/result"), 404, "error-not-found")
        for authorization in (None, "Bearer first-session", "second-session", "Basic second-session"):
            with httpx.Client(base_url=str(client.base_url), timeout=3) as untrusted:
                if authorization is not None:
                    untrusted.headers["Authorization"] = authorization
                for method, url in (("GET", "/api/v1/health"),
                                    ("POST", "/api/v1/scans"),
                                    ("GET", accepted.status_url),
                                    ("GET", accepted.status_url + "/result"),
                                    ("GET", "/unknown")):
                    kwargs = {"json": fixture("request")} if method == "POST" else {}
                    assert_error(untrusted.request(method, url, **kwargs), 401, "error-token")
        # Empty session must not reuse the old process's cached result.
        response = client.post("/api/v1/scans", json={**fixture("request"), "reuse_completed": True})
        assert response.status_code == 202
        new = ScanAccepted.model_validate_json(response.content)
        assert new.scan_id != accepted.scan_id
        assert new.full_commit_hash == sha

    import tempfile
    # basetemp can live inside this checkout; Git would discover its parent .git.
    with tempfile.TemporaryDirectory() as not_git:
        with engine(Path(not_git), "third-session") as client:
            assert_error(client.post("/api/v1/scans", json=fixture("request")), 422, "error-workspace")


@pytest.mark.parametrize("initial_dirty", [False, True])
def test_reuse_respects_dirty_snapshot(repository, initial_dirty):
    repo, _ = repository
    source = repo / "sample.py"
    original = source.read_bytes()
    if initial_dirty:
        source.write_text("dirty\n", encoding="utf-8")
    with TestClient(create_app(repo, "test-token"), headers={"Authorization": "Bearer test-token"}) as client:
        first = client.post("/api/v1/scans", json=fixture("request")).json()
        old = client.get(first["status_url"] + "/result").json()
        assert old["warnings"] == (fixture("warning-dirty")["warnings"] if initial_dirty else [])
        source.write_bytes(original if initial_dirty else b"dirty\n")
        response = client.post("/api/v1/scans", json={**fixture("request"), "reuse_completed": True})
        assert response.status_code == 202
        second = response.json()
        assert second["scan_id"] != first["scan_id"]
        new = client.get(second["status_url"] + "/result").json()
        assert new["warnings"] == ([] if initial_dirty else fixture("warning-dirty")["warnings"])
        assert client.get(first["status_url"] + "/result").json() == old
        reused = client.post("/api/v1/scans", json={**fixture("request"), "reuse_completed": True})
        assert reused.status_code == 200
        assert reused.json()["scan_id"] == second["scan_id"]


def test_report_integrates_rename_and_binary_warning(repository):
    repo, _ = repository
    def git(*args):
        subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True)
    git("mv", "sample.py", "tên mới.py")
    (repo / "binary.py").write_bytes(b"\0binary")
    git("add", ".")
    git("commit", "-m", "rename and binary fixture")
    with TestClient(create_app(repo, "test-token"), headers={"Authorization": "Bearer test-token"}) as client:
        accepted = client.post("/api/v1/scans", json=fixture("request"))
        assert accepted.status_code == 202
        url = accepted.json()["status_url"]
        response = client.get(url + "/result")
        assert response.status_code == 200
        report = ScanResult.model_validate_json(response.content)
        assert len(report.files) == 1
        assert report.files[0].path == "tên mới.py"
        assert report.files[0].churn == 2
        assert report.files[0].touching_commits == 2
        assert len(report.warnings) == 1
        warning = report.warnings[0]
        assert warning.code == "BINARY_DIFF"
        assert warning.scope == "file"
        assert warning.file_path == "binary.py"
        assert client.get(url).json()["warnings"] == response.json()["warnings"]
