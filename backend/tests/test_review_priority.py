"""Within-scan review priority, evaluated on holdout v6 (CK-015/016)."""
import math

import pytest
from fastapi.testclient import TestClient

from backend import extraction
from backend.create_sprint2_demo import create_demo
from backend.review_priority import ReviewPriorityError, review_priority
from backend.sprint2_api import create_app, repository_identity


def report(*rows, history=True):
    return {"history_complete": history, "files": [{"path": p, "churn": c} for p, c in rows]}


def test_top_20_percent_by_within_repo_churn():
    rows = [(f"f{i}.py", i * 10) for i in range(10)]
    out = review_priority(report(*rows))
    assert out["total"] == 10 and out["flagged"] == 2
    assert [r["path"] for r in out["files"][:2]] == ["f9.py", "f8.py"]
    assert [r["priority"] for r in out["files"]].count("top") == 2
    assert out["official_risk_score_enabled"] is False and out["probability_available"] is False
    assert all("risk_score" not in r for r in out["files"])


def test_flag_count_rounds_up_and_handles_tiny_scans():
    assert review_priority(report(("a.py", 1)))["flagged"] == 1
    assert review_priority(report(*[(f"{i}.py", i) for i in range(11)]))["flagged"] == 3
    assert review_priority(report())["flagged"] == 0


def test_deterministic_ties_and_null_churn():
    out = review_priority(report(("b.py", 5), ("a.py", 5), ("c.py", None), ("d.py", 0)))
    order = [r["path"] for r in out["files"]]
    assert order[:2] == ["a.py", "b.py"]  # equal churn: path ascending
    assert next(r for r in out["files"] if r["path"] == "c.py")["z_churn"] == 0.0


def test_order_matches_frozen_v3_lr_ranking_term():
    # v3 LR: logit p = a + b*z_churn + repo terms (constant within one scan), b > 0.
    rows = [("x.py", 3), ("y.py", 300), ("z.py", 30), ("w.py", None)]
    out = review_priority(report(*rows))
    logs = [math.log1p(c) for _, c in rows if c is not None]
    mean = sum(logs) / len(logs)
    expected = sorted(rows, key=lambda r: -(0 if r[1] is None else math.log1p(r[1]) - mean))
    assert [r["path"] for r in out["files"]] == [p for p, _ in expected]


@pytest.mark.parametrize("bad", [report(("a.py", 1), history=False), {"history_complete": True},
                                 report(("a.py", 1), ("a.py", 2)), report(("a.py", -1)),
                                 report(("a.py", float("nan"))), report(("a.py", "10"))])
def test_rejects_unusable_reports(bad):
    with pytest.raises(ReviewPriorityError):
        review_priority(bad)


def test_input_is_not_mutated():
    source = report(("a.py", 1), ("b.py", 2))
    before = repr(source)
    review_priority(source)
    assert repr(source) == before


def test_actual_app_review_priority_route(tmp_path, monkeypatch):
    repo = tmp_path / "repo"
    original = extraction._git_env

    def env():
        values = original()
        values.update(GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="safe.directory", GIT_CONFIG_VALUE_0=str(repo.resolve()))
        return values
    monkeypatch.setattr(extraction, "_git_env", env)
    create_demo(repo)
    app = create_app(repo, "test-token", tmp_path / "db.sqlite3")  # no pilot model needed
    with TestClient(app, headers={"Authorization": "Bearer test-token"}) as client:
        accepted = client.post("/api/v1/scans", json={
            "repository_id": str(repository_identity(repo)), "revision": "HEAD",
            "model_id": "git-metrics-only", "configuration_id": "python-sprint2-v2"})
        assert accepted.status_code == 202, accepted.text
        url = accepted.json()["status_url"]
        assert client.get(url).json()["status"] == "completed"
        before = client.get(url + "/result").json()
        response = client.get(url + "/review-priority")
        assert response.status_code == 200, response.text
        data = response.json()
        assert data["status"] == "evaluated_ranking_holdout_v6" and data["policy"] == "within_repo_top20_log_churn_v3"
        assert data["total"] == len(before["files"]) and data["flagged"] == math.ceil(0.2 * data["total"])
        assert {r["path"] for r in data["files"]} == {f["path"] for f in before["files"]}
        assert all(f["risk_score"] is None for f in client.get(url + "/result").json()["files"])
        assert client.get(url + "/result").json() == before
        assert client.get(url + "/review-priority", headers={"Authorization": "Bearer wrong"}).status_code == 401
        assert client.get("/api/v1/scans/missing/review-priority").status_code == 404
