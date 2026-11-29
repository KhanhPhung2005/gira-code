"""Path A: experimental ML review ranking with the frozen rank_v6 model."""
import json
import math
import os

import pytest
from fastapi.testclient import TestClient

from backend import extraction
from backend.ml_ranking import (MODEL_PATH, STATUS, MlRankingError, _percentile_ranks, commits_365d, load_model,
                                ml_ranking)
from backend.sprint2_api import create_app, repository_identity
from backend.tests.test_bugfix_labels import make_repo

DAY = 86400
S = 1_800_000_000


def report(files, commits=(), complete=True):
    return {"history_complete": complete, "snapshot_timestamp": S, "files": files,
            "commits": [{"commit": c, "committed_at": t, "on_first_parent": True} for c, t in commits]}


def f(path, churn, eloc, touched=()):
    return {"path": path, "churn": churn, "executable_loc": eloc,
            "changes": [{"commit": c} for c in touched]}


def test_frozen_model_is_pinned():
    model = load_model()
    assert model["model"] == "gira-rank-v6" and model["features"] == ["churn", "executable_loc", "commits_365d"]
    assert model["weights"]["executable_loc"] > model["weights"]["commits_365d"] > model["weights"]["churn"] > 0


def test_changed_model_file_is_refused(tmp_path):
    data = json.loads(MODEL_PATH.read_text(encoding="utf-8"))
    data["weights"]["churn"] = 9.0
    bad = tmp_path / "rank_v6.json"
    bad.write_text(json.dumps(data), encoding="utf-8")
    with pytest.raises(MlRankingError) as exc:
        load_model(bad)
    assert exc.value.code == "MODEL_CHANGED"


def test_percentile_ranks_match_training_transform():
    # ties share the average rank; a missing value sits at the scan mean (z = 0) like in training
    assert _percentile_ranks([1, 1, 10, 100]) == [0.375, 0.375, 0.75, 1.0]
    ranks = _percentile_ranks([0, None, 1000])
    assert ranks[0] < ranks[1] < ranks[2]
    assert _percentile_ranks([5, 5, 5]) == [2 / 3] * 3


def test_commits_365d_counts_only_the_last_year():
    commits = {"old": S - 400 * DAY, "edge": S - 365 * DAY, "new": S - 10 * DAY, "newer": S - DAY}
    file = f("pkg/a.py", 1, 1, ["old", "edge", "new", "newer", "new"])
    assert commits_365d(file, S, commits) == 2  # 'edge' is exactly 365 days old: outside, as in training


def test_ranking_orders_explains_and_flags_top_20_percent():
    commits = [(f"c{i}", S - i * DAY) for i in range(1, 9)]
    files = [f("pkg/big.py", 900, 400, ["c1", "c2", "c3", "c4"]), f("pkg/mid.py", 300, 120, ["c5", "c6"]),
             f("pkg/small.py", 20, 30, ["c7"]), f("pkg/tiny.py", 5, 4, []), f("pkg/none.py", None, None, []),
             f("tests/test_big.py", 5000, 900, ["c8"])]
    out = ml_ranking(report(files, commits))
    assert out["status"] == STATUS and out["official"] is False and out["official_risk_score_enabled"] is False
    assert [r["path"] for r in out["files"]][:2] == ["pkg/big.py", "pkg/mid.py"]
    assert out["total"] == 5 and out["flagged"] == math.ceil(0.2 * 5) == 1
    assert [r["priority"] for r in out["files"]] == ["top"] + ["normal"] * 4
    assert out["unscored_files"] == [{"path": "tests/test_big.py", "reason": "OUT_OF_SCOPE"}]
    top = out["files"][0]
    assert top["features"] == {"churn": 900, "executable_loc": 400, "commits_365d": 4}
    assert abs(sum(top["contributions"].values()) - top["score"]) < 1e-5
    assert top["top_factor"] == "executable_loc"
    assert next(r for r in out["files"] if r["path"] == "pkg/none.py")["missing"] == ["churn", "executable_loc"]
    assert ml_ranking(report(files, commits)) == out  # deterministic


def test_unusable_reports_are_refused():
    files = [f("pkg/a.py", 1, 1), f("pkg/b.py", 2, 2), f("pkg/c.py", 3, 3)]
    with pytest.raises(MlRankingError) as exc:
        ml_ranking(report(files, complete=False))
    assert exc.value.code == "HISTORY_INCOMPLETE"
    with pytest.raises(MlRankingError) as exc:
        ml_ranking(report(files[:2] + [f("setup.py", 1, 1)]))
    assert exc.value.code == "TOO_FEW_FILES"


def test_ml_ranking_route(tmp_path, monkeypatch):
    repo = tmp_path / "repo"
    original = extraction._git_env

    def env():
        values = original()
        values.update(GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="safe.directory", GIT_CONFIG_VALUE_0=str(repo.resolve()))
        return values
    monkeypatch.setattr(extraction, "_git_env", env)
    make_repo(repo)
    app = create_app(repo, "test-token", tmp_path / "db.sqlite3")
    with TestClient(app, headers={"Authorization": "Bearer test-token"}) as client:
        accepted = client.post("/api/v1/scans", json={
            "repository_id": str(repository_identity(repo)), "revision": "HEAD",
            "model_id": "git-metrics-only", "configuration_id": "python-sprint2-v2"})
        assert accepted.status_code == 202, accepted.text
        url = accepted.json()["status_url"]
        assert client.get(url).json()["status"] == "completed"
        before = client.get(url + "/result").json()
        data = client.get(url + "/ml-ranking").json()
        assert data["status"] == "experimental_ml_ranking" and data["model"] == "gira-rank-v6"
        assert {r["path"] for r in data["files"]} == {f"pkg/{n}.py" for n in "abcde"}
        assert {u["path"] for u in data["unscored_files"]} == {"tests/test_a.py"}
        assert [r["rank"] for r in data["files"]] == list(range(1, 6)) and data["flagged"] == 1
        assert client.get(url + "/result").json() == before  # the scan report is not changed
        assert client.get(url + "/ml-ranking", headers={"Authorization": "Bearer wrong"}).status_code == 401
        assert client.get("/api/v1/scans/missing/ml-ranking").status_code == 404


def test_health_reports_whether_rank_v6_can_serve(tmp_path, monkeypatch):
    """/health must not advertise the ML ranking when the frozen model failed to load (route answers 500)."""
    from backend import scoring_routes
    repo = tmp_path / "repo"
    make_repo(repo)
    with TestClient(create_app(repo, "t", tmp_path / "ok.sqlite3"), headers={"Authorization": "Bearer t"}) as client:
        assert client.get("/api/v1/health").json()["ml_ranking"] == "experimental"

    def broken():
        raise MlRankingError("MODEL_CHANGED", "The frozen rank_v6 model does not match its SHA-256.", 500)
    monkeypatch.setattr(scoring_routes, "load_ml_model", broken)
    with TestClient(create_app(repo, "t", tmp_path / "broken.sqlite3"), headers={"Authorization": "Bearer t"}) as client:
        assert client.get("/api/v1/health").json()["ml_ranking"] == "unavailable"
        assert client.get("/api/v1/scans/missing/ml-ranking").status_code == 500
