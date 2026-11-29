"""Pilot amendment A1: research labeling on public repositories (no push permission, recorded as 'research')."""
import json
import sqlite3
import urllib.error

import pytest
from fastapi.testclient import TestClient

from backend import extraction
from backend.bugfix_labels import LabelError, Permission
from backend.research_labeling import RESEARCH_LEVEL, ResearchLabelChecker
from backend.sprint2_api import create_app, repository_identity
from backend.tests.test_bugfix_labels import FakeResponse, _pass_manifest, make_repo

TOKEN = "gh-research-token"


def opener_for(repo_body, status=None):
    calls = []

    def opener(req):
        calls.append(req.full_url)
        if status:
            raise urllib.error.HTTPError(req.full_url, status, "x", {}, None)
        body = repo_body if "/repos/" in req.full_url else {"login": "bob"}
        return FakeResponse(json.dumps(body).encode())
    return opener, calls


def test_research_checker_needs_identity_not_push_and_caches():
    opener, calls = opener_for({"private": False, "permissions": {"pull": True, "push": False}})
    checker = ResearchLabelChecker(opener)
    assert checker.check("acme/demo", TOKEN) == Permission("bob", RESEARCH_LEVEL)
    assert checker.check("acme/demo", TOKEN) == Permission("bob", "research")
    assert calls == ["https://api.github.com/repos/acme/demo", "https://api.github.com/user"]


@pytest.mark.parametrize("body", [{"private": True}, {}, {"private": None}])
def test_research_checker_refuses_private_or_unknown_visibility(body):
    opener, calls = opener_for(body)
    with pytest.raises(LabelError) as exc:
        ResearchLabelChecker(opener).check("acme/demo", TOKEN)
    assert exc.value.code == "REPO_NOT_PUBLIC" and exc.value.status_code == 403
    assert calls == ["https://api.github.com/repos/acme/demo"]  # no identity lookup for a refused repository


def test_research_checker_keeps_token_and_github_errors():
    for status, code in ((401, "GITHUB_TOKEN_INVALID"), (404, "REPO_PERMISSION_DENIED"), (500, "GITHUB_UNAVAILABLE")):
        opener, _ = opener_for({}, status)
        with pytest.raises(LabelError) as exc:
            ResearchLabelChecker(opener).check("acme/demo", TOKEN)
        assert exc.value.code == code
    with pytest.raises(LabelError) as exc:
        ResearchLabelChecker(opener_for({"private": False})[0]).check("acme/demo", "bad token")
    assert exc.value.code == "GITHUB_TOKEN_REQUIRED"


@pytest.fixture
def research_service(tmp_path, monkeypatch):
    repo = tmp_path / "repo"
    original = extraction._git_env

    def env():
        values = original()
        values.update(GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="safe.directory", GIT_CONFIG_VALUE_0=str(repo.resolve()))
        return values
    monkeypatch.setattr(extraction, "_git_env", env)
    make_repo(repo)
    opener, _ = opener_for({"private": False, "permissions": {"pull": True}})
    app = create_app(repo, "test-token", tmp_path / "db.sqlite3", label_checker=ResearchLabelChecker(opener),
                     research_labeling=True)
    client = TestClient(app, headers={"Authorization": "Bearer test-token"})
    client.__enter__()
    accepted = client.post("/api/v1/scans", json={
        "repository_id": str(repository_identity(repo)), "revision": "HEAD",
        "model_id": "git-metrics-only", "configuration_id": "python-sprint2-v2"})
    assert accepted.status_code == 202, accepted.text
    url = accepted.json()["status_url"]
    assert client.get(url).json()["status"] == "completed"
    yield client, url
    client.__exit__(None, None, None)


def test_research_mode_records_research_permission_and_never_the_token(research_service, tmp_path):
    client, url = research_service
    info = client.get("/api/v1/repository/labeling").json()
    assert info["labeling_mode"] == "research" and info["required_permission"] == "research"
    assert info["official_risk_score_enabled"] is False
    assert client.get("/api/v1/health").json()["labeling_mode"] == "research"
    verify = client.post("/api/v1/repository/labeling/verify", headers={"X-GitHub-Token": TOKEN}).json()
    assert verify == {"github_repository": "acme/demo", "login": "bob", "permission": "research", "can_label": True}
    commits = client.get(url + "/bugfix-candidates").json()["commits"]
    for c in commits:
        r = client.put(f"/api/v1/repository/bugfix-labels/{c['commit']}", json={"label": "not_bugfix"},
                       headers={"X-GitHub-Token": TOKEN})
        assert r.status_code == 200 and r.json()["permission"] == "research" and r.json()["labeled_by"] == "bob"
    assert client.put(f"/api/v1/repository/bugfix-labels/{commits[0]['commit']}", json={"label": "bugfix"}).status_code == 401
    data = client.get(url + "/defect-probability").json()
    assert data["official_risk_score_enabled"] is False  # research labels never give an official risk_score
    assert all(f["risk_score"] is None for f in data["files"])
    db = sqlite3.connect(tmp_path / "db.sqlite3")
    assert {r[0] for r in db.execute("SELECT permission FROM bugfix_labels")} == {"research"}
    assert {r[0] for r in db.execute("SELECT permission FROM bugfix_label_events")} == {"research"}
    assert TOKEN not in "\n".join(db.iterdump())


def test_push_mode_is_the_default(tmp_path, monkeypatch):
    repo = tmp_path / "repo"
    original = extraction._git_env
    monkeypatch.setattr(extraction, "_git_env", lambda: {**original(), "GIT_CONFIG_COUNT": "1",
                        "GIT_CONFIG_KEY_0": "safe.directory", "GIT_CONFIG_VALUE_0": str(repo.resolve())})
    make_repo(repo)
    with TestClient(create_app(repo, "t", tmp_path / "db.sqlite3"), headers={"Authorization": "Bearer t"}) as client:
        info = client.get("/api/v1/repository/labeling").json()
        assert info["labeling_mode"] == "push" and info["required_permission"] == "push"
        assert client.get("/api/v1/health").json()["labeling_mode"] == "push"


def test_research_mode_cannot_be_combined_with_an_official_risk_score(tmp_path):
    with pytest.raises(ValueError):
        create_app(tmp_path / "repo", "t", tmp_path / "db.sqlite3", research_labeling=True,
                   risk_score_enablement=_pass_manifest(tmp_path / "pilot"))


def test_research_labels_never_count_in_a_normally_started_service(research_service, tmp_path):
    """A1 section 6: restarting the same repository without --research-labeling (even with a PASS manifest)
    must not compute a probability or an official risk_score from the research labels left in the database."""
    client, url = research_service
    for c in client.get(url + "/bugfix-candidates").json()["commits"]:
        assert client.put(f"/api/v1/repository/bugfix-labels/{c['commit']}", json={"label": "not_bugfix"},
                          headers={"X-GitHub-Token": TOKEN}).status_code == 200
    assert client.get(url + "/bugfix-candidates").json()["complete"] is True
    client.__exit__(None, None, None)  # one service per database: stop the research service first
    repo = tmp_path / "repo"
    app = create_app(repo, "test-token", tmp_path / "db.sqlite3", risk_score_enablement=_pass_manifest(tmp_path / "pilot"))
    with TestClient(app, headers={"Authorization": "Bearer test-token"}) as push:
        health = push.get("/api/v1/health").json()
        assert health["labeling_mode"] == "push" and health["official_risk_score"] is True
        assert health["risk_score_policy"] == "risk-score-v5-pilot-2026-11-19"
        candidates = push.get(url + "/bugfix-candidates").json()
        assert candidates["labeled"] == 0 and all(c["label"] is None for c in candidates["commits"])
        refused = push.get(url + "/defect-probability")
        assert refused.status_code == 409 and refused.json()["error"]["code"] == "LABELS_INSUFFICIENT"
    client.__enter__()  # the fixture stops it again


def test_health_reports_risk_score_off_without_a_manifest(research_service):
    client, _ = research_service
    health = client.get("/api/v1/health").json()
    assert health["official_risk_score"] is False and health["risk_score_policy"] is None


def test_research_mode_refuses_a_push_permission_checker(tmp_path):
    """Research mode must record 'research', so a normal (push) checker is a configuration error."""
    from backend.bugfix_labels import GitHubPermissionChecker
    with pytest.raises(ValueError, match="ResearchLabelChecker"):
        create_app(tmp_path / "repo", "t", tmp_path / "db.sqlite3", research_labeling=True,
                   label_checker=GitHubPermissionChecker())
