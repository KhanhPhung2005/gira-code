import shutil
from pathlib import Path
import subprocess
import pytest
from fastapi.testclient import TestClient
from backend.github_import import canonical_url, clone_public
from backend.sprint2_api import create_app

@pytest.mark.parametrize("value",["http://github.com/a/b","https://evil.com/a/b","https://github.com/a/b/tree/main","https://github.com/a/..","https://user@github.com/a/b"])
def test_invalid_url(value):
    with pytest.raises(ValueError):
        canonical_url(value)


def test_clone_timeout_stops_git_tree_and_removes_partial_repository(tmp_path, monkeypatch):
    destination = tmp_path / "repository"
    destination.mkdir()
    (destination / "partial-pack").write_bytes(b"incomplete")
    calls = []

    class SlowGit:
        pid = 12345

        def wait(self, timeout=None):
            calls.append(("wait", timeout))
            if timeout == 600:
                raise subprocess.TimeoutExpired("git clone", timeout)
            return 1

    monkeypatch.setattr("backend.github_import.subprocess.Popen", lambda *a, **k: SlowGit())
    if __import__("os").name == "nt":
        monkeypatch.setattr("backend.github_import.subprocess.run",
                            lambda args, **kwargs: calls.append(("stop", args)))
    else:
        monkeypatch.setattr("backend.github_import.os.killpg",
                            lambda pid, sig: calls.append(("stop", pid)))

    with pytest.raises(ValueError, match="timed out after 600 seconds"):
        clone_public("https://github.com/undertheseanlp/underthesea.git", destination)
    assert any(call[0] == "stop" for call in calls)
    assert calls[-1] == ("wait", 5)
    assert not destination.exists()

@pytest.mark.parametrize("with_pilot", [False, True])
def test_remote_scan(tmp_path,monkeypatch,with_pilot):
    repo=tmp_path/"fixture"
    repo.mkdir()
    (repo/"sample.py").write_text("def hello():\n    return 1\n")
    for args in [["init"],["config","user.name","Test"],["config","user.email","test@example.test"],["add","sample.py"],["commit","-m","initial"]]:
        subprocess.run(["git","-C",str(repo),*args],check=True,capture_output=True)
    def clone(url,target):
        assert url=="https://github.com/pallets/jinja.git"
        shutil.copytree(repo,target)
    monkeypatch.setattr("backend.github_import.clone_public",clone)
    model = None
    if with_pilot:
        from backend.tests.test_pilot_inference import pilot_artifact
        model = tmp_path / "pilot.joblib"
        pilot_artifact(model)
    headers={"Authorization":"Bearer test-token"}
    with TestClient(create_app(repo,"test-token",tmp_path/"bound.sqlite3", pilot_model=model)) as client:
        assert client.post("/api/v1/github/repositories",json={"url":"https://github.com/pallets/jinja"}).status_code==401
        imported=client.post("/api/v1/github/repositories",headers=headers,json={"url":"https://github.com/pallets/jinja"})
        assert imported.status_code==200,imported.text
        prefix="/github/"+imported.json()["session_id"]+"/api/v1"
        info=client.get(prefix+"/repository",headers=headers).json()
        assert client.get(prefix+"/health",headers=headers).json()["api_version"]=="v1"
        accepted=client.post(prefix+"/scans",headers=headers,json={"repository_id":info["repository_id"],"revision":"HEAD","model_id":"git-metrics-only","configuration_id":"python-sprint2-v2","reuse_completed":True})
        assert accepted.status_code==202,accepted.text
        route=prefix+"/scans/"+accepted.json()["scan_id"]
        assert accepted.json()["status_url"]==route  # status_url keeps the /github/<session> prefix
        assert client.get(route,headers=headers).json()["status"]=="completed"
        result=client.get(route+"/result",headers=headers)
        assert result.status_code==200,result.text
        assert result.json()["result_schema_version"]=="git-report-s2-v4"
        funcs=client.get(route+"/functions",headers=headers)
        assert funcs.status_code==200,funcs.text
        assert funcs.json()["items"][0]["qualified_name"]=="hello"
        source = client.get(route+"/source", headers=headers, params={"path": "sample.py"})
        assert source.status_code == 200, source.text
        assert source.json()["content"] == "def hello():\n    return 1\n"
        assert source.json()["scan_id"] == accepted.json()["scan_id"]
        findings = client.get(route+"/findings", headers=headers, params={"path": "sample.py"})
        assert findings.status_code == 200, findings.text
        assert findings.json()["scan_id"] == accepted.json()["scan_id"]
        assert findings.json()["items"] == []
        pilot = client.get(route+"/pilot-scores", headers=headers)
        assert pilot.status_code == (200 if with_pilot else 404), pilot.text
        if with_pilot:
            assert pilot.json()["scores"][0]["path"] == "sample.py"


def test_stale_github_sessions_are_removed_but_live_or_cloning_ones_are_kept(tmp_path):
    """The cache root is shared by every backend: only folders no running service owns may go."""
    import os
    import time
    from backend.github_import import remove_stale_sessions
    from backend.storage import database_owner
    root = tmp_path / "github"
    old = time.time() - 7200

    def session(name, lock=False, age=old):
        folder = root / name
        (folder / "repository" / ".git" / "objects").mkdir(parents=True)
        pack = folder / "repository" / ".git" / "objects" / "pack.idx"
        pack.write_bytes(b"x")
        os.chmod(pack, 0o444)  # Git writes read-only pack files; Windows needs the flag cleared
        if lock:
            (folder / "scans.sqlite3.lock").write_bytes(b"0")
        os.utime(folder, (age, age))
        return folder

    stopped = session("a" * 32, lock=True)             # lock file left by a stopped service
    abandoned = session("b" * 32)                       # clone that never got a database
    cloning = session("c" * 32, age=time.time())        # maybe being cloned by another service right now
    live = session("d" * 32, lock=True)                 # owned by a running service
    foreign = session("not-a-session")                  # never created by GIRA
    with database_owner(live / "scans.sqlite3"):
        removed = remove_stale_sessions(root)
    assert sorted(removed) == ["a" * 32, "b" * 32]
    assert not stopped.exists() and not abandoned.exists()
    assert cloning.exists() and live.exists() and foreign.exists()
    assert remove_stale_sessions(tmp_path / "missing") == []


def test_a_running_github_session_survives_cleanup(tmp_path, monkeypatch):
    from backend.github_import import remove_stale_sessions
    repo = tmp_path / "fixture"
    repo.mkdir()
    (repo / "sample.py").write_text("def hello():\n    return 1\n")
    for args in [["init"], ["config", "user.name", "Test"], ["config", "user.email", "test@example.test"],
                 ["add", "sample.py"], ["commit", "-m", "initial"]]:
        subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True)
    monkeypatch.setattr("backend.github_import.clone_public", lambda url, target: shutil.copytree(repo, target))
    headers = {"Authorization": "Bearer test-token"}
    with TestClient(create_app(repo, "test-token", tmp_path / "bound.sqlite3")) as client:
        first = client.post("/api/v1/github/repositories", headers=headers, json={"url": "https://github.com/pallets/jinja"})
        session = tmp_path / "github" / first.json()["session_id"]
        assert session.is_dir()
        assert remove_stale_sessions(tmp_path / "github") == []  # this service still serves it
        second = client.post("/api/v1/github/repositories", headers=headers, json={"url": "https://github.com/pallets/flask"})
        assert second.status_code == 200 and session.is_dir()
        assert client.get(f"/github/{first.json()['session_id']}/api/v1/health", headers=headers).status_code == 200
