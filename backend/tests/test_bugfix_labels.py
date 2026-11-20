"""User-confirmed bug-fix labels, permission checks and the v4 experimental probability."""
import io
import json
import math
import os
import sqlite3
import subprocess
import urllib.error

import pytest
from fastapi.testclient import TestClient

from backend import extraction
from backend.bugfix_labels import (GitHubPermissionChecker, LabelError, Permission, file_probabilities, github_slug,
                                   in_scope, load_params, predictive_interval)
from backend.sprint2_api import create_app, repository_identity

GOOD, OTHER = "gh-good-token", "gh-read-only"


class FakeChecker:
    def __init__(self):
        self.calls = []

    def check(self, slug, token):
        self.calls.append(slug)
        if token == GOOD:
            return Permission("alice", "push")
        if token == OTHER:
            raise LabelError("REPO_PERMISSION_DENIED", "no push", 403)
        raise LabelError("GITHUB_TOKEN_REQUIRED", "sign in", 401)


def make_repo(path, remote="https://github.com/acme/demo.git"):
    path.mkdir()

    def git(*args, date=None):
        env = dict(os.environ)
        if date:
            env.update(GIT_AUTHOR_DATE=date, GIT_COMMITTER_DATE=date)
        return subprocess.check_output(["git", "-C", str(path), *args], env=env).decode().strip()
    git("init", "-b", "main")
    for key, value in (("core.autocrlf", "false"), ("commit.gpgsign", "false"), ("user.name", "T"),
                       ("user.email", "t@example.test")):
        git("config", "--local", key, value)
    if remote:
        git("remote", "add", "origin", remote)
    (path / "pkg").mkdir()
    (path / "tests").mkdir()
    for name in "abcde":
        (path / "pkg" / f"{name}.py").write_text("x = 0\n", encoding="utf-8")
    (path / "tests" / "test_a.py").write_text("def test(): pass\n", encoding="utf-8")
    git("add", ".")
    git("commit", "-m", "initial", date="2025-06-01T00:00:00Z")
    month = 0
    for i, (msg, files) in enumerate([("fix crash in a", "a"), ("add feature", "b"), ("Fix typo in docs", "c"),
                                      ("refactor", "ab"), ("fix regression in c", "c"), ("tweak", "d"),
                                      ("more work", "a"), ("bug: wrong value", "b")]):
        month = 7 + i
        for name in files:
            p = path / "pkg" / f"{name}.py"
            p.write_text(p.read_text() + f"y{i} = {i}\n" * (i + 1), encoding="utf-8")
        git("add", ".")
        year, mon = (2025, month) if month <= 12 else (2026, month - 12)
        git("commit", "-m", msg, date=f"{year}-{mon:02d}-15T00:00:00Z")
    return git("rev-parse", "HEAD")


@pytest.fixture
def service(tmp_path, monkeypatch):
    repo = tmp_path / "repo"
    original = extraction._git_env

    def env():
        values = original()
        values.update(GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="safe.directory", GIT_CONFIG_VALUE_0=str(repo.resolve()))
        return values
    monkeypatch.setattr(extraction, "_git_env", env)

    def start(mode="on", remote="https://github.com/acme/demo.git", enablement=None):
        make_repo(repo, remote)
        checker = FakeChecker()
        app = create_app(repo, "test-token", tmp_path / "db.sqlite3", label_checker=checker, probability_mode=mode,
                         risk_score_enablement=enablement)
        client = TestClient(app, headers={"Authorization": "Bearer test-token"})
        client.__enter__()
        accepted = client.post("/api/v1/scans", json={
            "repository_id": str(repository_identity(repo)), "revision": "HEAD",
            "model_id": "git-metrics-only", "configuration_id": "python-sprint2-v2"})
        assert accepted.status_code == 202, accepted.text
        url = accepted.json()["status_url"]
        assert client.get(url).json()["status"] == "completed"
        return client, url, checker
    yield start


def label_all(client, url, truth=lambda c: "fix" in c["subject"].lower() or "bug" in c["subject"].lower()):
    for c in client.get(url + "/bugfix-candidates").json()["commits"]:
        r = client.put(f"/api/v1/repository/bugfix-labels/{c['commit']}",
                       json={"label": "bugfix" if truth(c) else "not_bugfix"}, headers={"X-GitHub-Token": GOOD})
        assert r.status_code == 200, r.text


def test_candidates_list_keyword_commits_and_a_sample(service):
    client, url, _ = service()
    data = client.get(url + "/bugfix-candidates").json()
    subjects = {c["subject"]: c["reason"] for c in data["commits"]}
    assert subjects["fix crash in a"] == "keyword" and subjects["fix regression in c"] == "keyword"
    assert subjects["bug: wrong value"] == "keyword"
    assert subjects["Fix typo in docs"] == "random_sample"  # documentation fix is not a keyword candidate
    assert data["required"] == len(data["commits"]) and data["labeled"] == 0 and not data["complete"]
    assert data["github_repository"] == "acme/demo"
    assert all(c["label"] is None for c in data["commits"])
    # deterministic for the same scan
    assert client.get(url + "/bugfix-candidates").json() == data


def test_only_users_with_push_permission_can_label(service):
    client, url, checker = service()
    commit = client.get(url + "/bugfix-candidates").json()["commits"][0]["commit"]
    path = f"/api/v1/repository/bugfix-labels/{commit}"
    assert client.put(path, json={"label": "bugfix"}).status_code == 401
    assert client.put(path, json={"label": "bugfix"}, headers={"X-GitHub-Token": OTHER}).status_code == 403
    ok = client.put(path, json={"label": "bugfix"}, headers={"X-GitHub-Token": GOOD})
    assert ok.status_code == 200 and ok.json()["labeled_by"] == "alice"
    assert checker.calls and set(checker.calls) == {"acme/demo"}
    row = next(c for c in client.get(url + "/bugfix-candidates").json()["commits"] if c["commit"] == commit)
    assert row["label"] == "bugfix" and row["labeled_by"] == "alice"
    # clearing is also a permissioned, audited change
    assert client.put(path, json={"label": None}, headers={"X-GitHub-Token": GOOD}).status_code == 200
    assert client.put(path, json={"label": "maybe"}, headers={"X-GitHub-Token": GOOD}).status_code == 422
    assert client.put("/api/v1/repository/bugfix-labels/abc", json={"label": "bugfix"},
                      headers={"X-GitHub-Token": GOOD}).status_code == 422
    assert client.put("/api/v1/repository/bugfix-labels/" + "0" * 40, json={"label": "bugfix"},
                      headers={"X-GitHub-Token": GOOD}).status_code == 404
    verify = client.post("/api/v1/repository/labeling/verify", headers={"X-GitHub-Token": GOOD}).json()
    assert verify == {"github_repository": "acme/demo", "login": "alice", "permission": "push", "can_label": True}
    assert client.put(path, json={"label": "bugfix"}, headers={"X-GitHub-Token": GOOD,
                                                               "Authorization": "Bearer wrong"}).status_code == 401


def test_labels_are_audited_and_token_is_never_stored(service, tmp_path):
    client, url, _ = service()
    label_all(client, url)
    db = sqlite3.connect(tmp_path / "db.sqlite3")
    dump = "\n".join(db.iterdump())
    assert GOOD not in dump
    events = db.execute("SELECT COUNT(*) FROM bugfix_label_events").fetchone()[0]
    labels = db.execute("SELECT COUNT(*) FROM bugfix_labels").fetchone()[0]
    assert events == labels > 0
    assert db.execute("PRAGMA user_version").fetchone()[0] == 2


def test_no_github_remote_means_no_labeling(service):
    client, url, _ = service(remote=None)
    info = client.get("/api/v1/repository/labeling").json()
    assert info["labeling_supported"] is False and info["github_repository"] is None
    commit = client.get(url + "/bugfix-candidates").json()["commits"][0]["commit"]
    r = client.put(f"/api/v1/repository/bugfix-labels/{commit}", json={"label": "bugfix"},
                   headers={"X-GitHub-Token": GOOD})
    assert r.status_code == 409 and r.json()["error"]["code"] == "REPO_REMOTE_UNSUPPORTED"


def test_probability_requires_complete_labels_and_can_be_turned_off(service):
    client, url, _ = service(mode="off")
    r = client.get(url + "/defect-probability")
    assert r.status_code == 409 and r.json()["error"]["code"] == "LABELS_INSUFFICIENT"
    assert r.json()["error"]["details"]["labeled"] == 0
    label_all(client, url)
    r = client.get(url + "/defect-probability")
    assert r.status_code == 409 and r.json()["error"]["code"] == "PROBABILITY_DISABLED"
    assert "probability" not in r.text.split("message")[0]


def test_probability_is_on_by_default_and_calibrated_to_the_repo_rate(service):
    client, url, _ = service()
    label_all(client, url)
    r = client.get(url + "/defect-probability")
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["status"] == "validated_holdout_v5" and data["official_risk_score_enabled"] is False
    assert data["validation"]["gates_passed"] == ["H1", "H2", "H3", "H4", "H5"] and data["validation"]["reproduction_h5"] == "passed"
    files = data["files"]
    assert {f["path"] for f in files} == {f"pkg/{n}.py" for n in "abcde"}  # tests/ excluded
    assert data["excluded_files"] >= 1
    mu = data["repository_rate"]["estimate"]
    assert abs(sum(f["probability"] for f in files) / len(files) - mu) < 1e-4
    lo, hi = data["repository_rate"]["interval90"]
    assert 0 <= lo <= mu <= hi <= 1
    for f in files:
        assert f["interval90"][0] <= f["probability"] <= f["interval90"][1]
    # higher churn never gets a lower probability
    by_z = sorted(files, key=lambda f: f["z_churn"])
    assert all(a["probability"] <= b["probability"] + 1e-12 for a, b in zip(by_z, by_z[1:]))
    p = load_params()
    rates = data["repository_rate"]["past_quarter_rates"]
    assert mu == pytest.approx((sum(rates) + p["m"] * p["mu0"]) / (4 + p["m"]), abs=1e-6)


def test_file_probability_math():
    z = [-1.0, 0.0, 2.0]
    p = file_probabilities(z, 1.3, 0.1)
    assert sum(p) / 3 == pytest.approx(0.1, abs=1e-9) and p[0] < p[1] < p[2]
    lo, hi = predictive_interval(0.1, 12, 200, 4000, 7)
    assert lo < 0.1 < hi and predictive_interval(0.1, 12, 200, 4000, 7) == (lo, hi)


def test_scope_and_remote_parsing():
    assert in_scope("pkg/a.py") and not in_scope("tests/a.py") and not in_scope("pkg/test_a.py")
    assert not in_scope("setup.py")
    assert github_slug("https://github.com/acme/demo.git") == "acme/demo"
    assert github_slug("git@github.com:acme/demo.git\n") == "acme/demo"
    assert github_slug("ssh://git@github.com/acme/demo") == "acme/demo"
    assert github_slug("https://gitlab.com/acme/demo.git") is None
    assert github_slug("https://github.com/acme/..") is None


class FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def opener_for(perms, status=None):
    calls = []

    def opener(req):
        calls.append(req.full_url)
        if status:
            raise urllib.error.HTTPError(req.full_url, status, "x", {}, None)
        body = {"permissions": perms} if "/repos/" in req.full_url else {"login": "alice"}
        return FakeResponse(json.dumps(body).encode())
    return opener, calls


def test_github_checker_requires_push_and_caches():
    opener, calls = opener_for({"pull": True, "push": True})
    checker = GitHubPermissionChecker(opener)
    assert checker.check("acme/demo", "t1") == Permission("alice", "push")
    assert checker.check("acme/demo", "t1") == Permission("alice", "push")
    assert calls == ["https://api.github.com/repos/acme/demo", "https://api.github.com/user"]
    opener, _ = opener_for({"pull": True, "push": False})
    with pytest.raises(LabelError) as exc:
        GitHubPermissionChecker(opener).check("acme/demo", "t2")
    assert exc.value.code == "REPO_PERMISSION_DENIED"
    opener, _ = opener_for({"admin": True})
    assert GitHubPermissionChecker(opener).check("acme/demo", "t3").level == "admin"
    for status, code in ((401, "GITHUB_TOKEN_INVALID"), (404, "REPO_PERMISSION_DENIED"), (500, "GITHUB_UNAVAILABLE")):
        opener, _ = opener_for({}, status)
        with pytest.raises(LabelError) as exc:
            GitHubPermissionChecker(opener).check("acme/demo", "t4")
        assert exc.value.code == code
    with pytest.raises(LabelError) as exc:
        GitHubPermissionChecker(opener).check("acme/demo", "bad token")
    assert exc.value.code == "GITHUB_TOKEN_REQUIRED"


def test_frozen_params_are_checked():
    p = load_params()
    assert p["model"] == "gira-defect-probability-v5"
    assert p["phi"] == 8 and p["m"] == 2 and math.isclose(p["mu0"], 0.0862, abs_tol=1e-3)



def _pass_manifest(folder, verdict="PASS"):
    """A pilot PASS manifest as written by pilot_tools.py evaluate (see test_risk_scoring.py for the rejections)."""
    import hashlib
    from backend.bugfix_labels import PARAMS_SHA256
    from backend.risk_scoring import PILOT_PROTOCOL_SHA256
    folder.mkdir(exist_ok=True)
    result = folder / "pilot_result.json"
    result.write_text(json.dumps({"verdict": "PASS", "gates": {"A_agreement": True, "B_retro_H1_H3": True}}), encoding="utf-8")
    manifest = folder / "risk_score_enablement.json"
    manifest.write_text(json.dumps({
        "kind": "gira-risk-score-enablement-v1", "verdict": verdict, "model": "gira-defect-probability-v5",
        "params_sha256": PARAMS_SHA256, "protocol_sha256": PILOT_PROTOCOL_SHA256,
        "result_sha256": hashlib.sha256(result.read_bytes()).hexdigest(), "repos": 3, "created_at": "2026-11-19"}),
        encoding="utf-8")
    return manifest


def test_risk_score_stays_null_without_the_pilot_manifest(service):
    client, url, _ = service()
    label_all(client, url)
    data = client.get(url + "/defect-probability").json()
    assert data["official_risk_score_enabled"] is False and data["risk_score"]["enabled"] is False
    assert all(f["risk_score"] is None and f["risk_score_reason"] == "PILOT_NOT_PASSED" for f in data["files"])
    assert data["unscored_files"] and all(u["risk_score_reason"] == "OUT_OF_SCOPE" for u in data["unscored_files"])
    assert not {u["path"] for u in data["unscored_files"]} & {f["path"] for f in data["files"]}
    assert client.get("/api/v1/repository/labeling").json()["official_risk_score_enabled"] is False


def test_pilot_pass_manifest_fills_official_risk_score(service, tmp_path):
    client, url, _ = service(enablement=_pass_manifest(tmp_path / "pilot"))
    label_all(client, url)
    data = client.get(url + "/defect-probability").json()
    assert data["official_risk_score_enabled"] is True and data["risk_score"]["enabled"] is True
    assert data["risk_score"]["model"] == "gira-defect-probability-v5"
    assert all(f["risk_score"] == f["probability"] and f["risk_score_reason"] is None for f in data["files"])
    assert client.get("/api/v1/repository/labeling").json()["official_risk_score_enabled"] is True


def test_invalid_manifest_stops_the_service(tmp_path):
    from backend.risk_scoring import EnablementError
    with pytest.raises(EnablementError):
        create_app(tmp_path / "repo", "t", tmp_path / "db.sqlite3",
                   risk_score_enablement=_pass_manifest(tmp_path / "pilot", verdict="FAIL"))
