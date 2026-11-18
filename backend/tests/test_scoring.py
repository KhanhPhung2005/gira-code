"""C7C1-22 unit and actual app/extractor/model integration checks."""
from concurrent.futures import ThreadPoolExecutor
from threading import Event
import pytest
from fastapi.testclient import TestClient
from backend.scoring import RankingService, ScoringLimits, ScoringError
from backend.tests.test_pilot_inference import pilot_artifact
from backend import extraction
from backend.create_sprint2_demo import create_demo
from backend.sprint2_api import create_app, repository_identity


class FakeScorer:
    def score(self, report):
        return [dict(path=f["path"], pilot_score=f["value"]) for f in report["files"]]


def report(*rows):
    return {"files": [dict(path=p, value=v) for p, v in rows]}


def test_order_pages_and_immutability():
    source = report(("z.py", .2), ("b.py", .9), ("a.py", .9))
    service = RankingService(FakeScorer())
    page = service.rank(source, limit=2)
    assert [r["path"] for r in page["scores"]] == ["a.py", "b.py"]
    assert page["next_offset"] == 2
    assert service.rank(source, offset=2)["scores"][0]["rank"] == 3
    assert source["files"][0]["path"] == "z.py"
    assert service.rank(source, offset=99)["scores"] == []
    assert service.rank(report())["total"] == 0


@pytest.mark.parametrize("value", [float("nan"), float("inf"), -.1, 1.1, True, "0.5", None])
def test_bad_scores(value):
    with pytest.raises(ScoringError, match="Invalid model"):
        RankingService(FakeScorer()).rank(report(("a", value)))


def test_input_limit_before_inference():
    class Never:
        def score(self, report):
            pytest.fail("Must reject before inference")
    with pytest.raises(ScoringError) as err:
        RankingService(Never(), ScoringLimits(max_files_per_job=1)).rank(report(("a", .1), ("b", .2)))
    assert err.value.status_code == 413


def test_release_after_failure():
    class FailOnce(FakeScorer):
        calls = 0
        def score(self, source):
            self.calls += 1
            if self.calls == 1:
                raise ValueError("bad features")
            return super().score(source)
    service = RankingService(FailOnce())
    with pytest.raises(ScoringError):
        service.rank(report(("a", .1)))
    assert service.rank(report(("a", .1)))["total"] == 1


def test_concurrent_job_limit():
    entered, release = Event(), Event()
    class Blocking(FakeScorer):
        def score(self, source):
            entered.set()
            assert release.wait(5)
            return super().score(source)
    service = RankingService(Blocking())
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending = pool.submit(service.rank, report(("a", .1)))
        try:
            assert entered.wait(2)
            with pytest.raises(ScoringError) as err:
                service.rank(report(("a", .1)))
            assert err.value.status_code == 429
        finally:
            release.set()
        assert pending.result(2)["total"] == 1


@pytest.mark.parametrize("rows", [[], [{"path": "other", "pilot_score": .5}],
    [{"path": "a", "pilot_score": .5}, {"path": "a", "pilot_score": .5}]])
def test_incomplete_or_duplicate_predictions(rows):
    class Bad:
        def score(self, source):
            return rows
    with pytest.raises(ScoringError):
        RankingService(Bad()).rank(report(("a", .5)))


def test_actual_app_scan_and_ranking(tmp_path, monkeypatch):
    repo = tmp_path / "repo"
    monkeypatch.setenv("GIT_CONFIG_COUNT", "1")
    monkeypatch.setenv("GIT_CONFIG_KEY_0", "safe.directory")
    monkeypatch.setenv("GIT_CONFIG_VALUE_0", str(repo.resolve()))
    original = extraction._git_env
    def env():
        values = original()
        values.update(GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="safe.directory",
                      GIT_CONFIG_VALUE_0=str(repo.resolve()))
        return values
    monkeypatch.setattr(extraction, "_git_env", env)
    create_demo(repo)
    model = tmp_path / "pilot.joblib"
    pilot_artifact(model)  # Explicit synthetic DummyClassifier, not a validated model.
    app = create_app(repo, "test-token", tmp_path / "db.sqlite3", pilot_model=model)
    with TestClient(app, headers={"Authorization": "Bearer test-token"}) as client:
        accepted = client.post("/api/v1/scans", json={
            "repository_id": str(repository_identity(repo)), "revision": "HEAD",
            "model_id": "git-metrics-only", "configuration_id": "python-sprint2-v2"})
        assert accepted.status_code == 202, accepted.text
        url = accepted.json()["status_url"]
        assert client.get(url).json()["status"] == "completed"
        before = client.get(url + "/result").json()
        response = client.get(url + "/ranking", params={"limit": 1})
        assert response.status_code == 200, response.text
        data = response.json()
        assert data["status"] == "pilot_not_validated"
        assert data["scores"][0]["rank"] == 1
        assert data["scores"][0]["pilot_score"] == .5
        assert data["total"] > 0
        assert client.get(url + "/result").json() == before
        assert client.get(url + "/ranking?limit=501").status_code == 422
        assert client.get(url + "/ranking?offset=-1").status_code == 422
        assert client.get(url + "/ranking", headers={"Authorization": "Bearer wrong"}).status_code == 401
        assert client.get("/api/v1/scans/missing/ranking").status_code == 404
        assert client.get(url + "/pilot-scores").status_code == 200
        print("DEMO_RANKING", data)
    plain = create_app(repo, "test-token", tmp_path / "plain.sqlite3")
    with TestClient(plain, headers={"Authorization": "Bearer test-token"}) as client:
        assert client.get("/api/v1/scans/missing/ranking").status_code == 503
