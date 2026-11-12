"""Checks for trusted artifact loading and Sprint 2 feature compatibility."""

import hashlib
import json

import joblib
import pandas as pd
import pytest
import sklearn
from sklearn.dummy import DummyClassifier

from backend import extraction
from backend.create_sprint2_demo import create_demo
from backend.extraction import extract
from backend.ml.predict_pilot import PilotScorer
from backend.sprint2_api import create_app
from backend.sprint2_contracts import FEATURE_NAMES, FEATURE_SCHEMA


def pilot_artifact(path):
    frame = pd.DataFrame([[1] * len(FEATURE_NAMES), [2] * len(FEATURE_NAMES)],
                         columns=FEATURE_NAMES)
    pipeline = DummyClassifier(strategy="prior").fit(frame, [0, 1])
    metadata = {
        "status": "pilot_not_validated",
        "feature_schema_version": FEATURE_SCHEMA,
        "feature_names": list(FEATURE_NAMES),
        "sklearn_version": sklearn.__version__,
    }
    joblib.dump({"pipeline": pipeline, **metadata}, path)
    metadata["artifact_sha256"] = hashlib.sha256(path.read_bytes()).hexdigest()
    path.with_suffix(".manifest.json").write_text(json.dumps(metadata), encoding="utf-8")


def test_pilot_scores_real_extractor_features_without_changing_report(tmp_path, monkeypatch):
    repo = tmp_path / "repo"
    # This machine's test directory is administrator-owned. Trust only the
    # exact disposable fixture path in this test process, not global Git config.
    monkeypatch.setenv("GIT_CONFIG_COUNT", "1")
    monkeypatch.setenv("GIT_CONFIG_KEY_0", "safe.directory")
    monkeypatch.setenv("GIT_CONFIG_VALUE_0", str(repo.resolve()))
    original_git_env = extraction._git_env
    def fixture_git_env():
        env = original_git_env()
        env.update(GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="safe.directory",
                   GIT_CONFIG_VALUE_0=str(repo.resolve()))
        return env
    monkeypatch.setattr(extraction, "_git_env", fixture_git_env)
    create_demo(repo)
    report = extract(repo).model_dump(mode="json")
    assert report["files"] and all(file["risk_score"] is None for file in report["files"])
    model = tmp_path / "pilot.joblib"
    pilot_artifact(model)
    scorer = PilotScorer(model)
    scores = scorer.score(report)
    assert [item["path"] for item in scores] == [file["path"] for file in report["files"]]
    assert all(0 <= item["pilot_score"] <= 1 for item in scores)
    assert all(file["risk_score"] is None for file in report["files"])

    database = tmp_path / "scans.sqlite3"
    plain = create_app(repo, "test-token", database)
    enabled = create_app(repo, "test-token", database, pilot_model=model)
    route = "/api/v1/scans/{scan_id}/pilot-scores"
    assert route not in [item.path for item in plain.routes]
    assert route in [item.path for item in enabled.routes]


def test_pilot_rejects_modified_artifact_and_incomplete_history(tmp_path):
    model = tmp_path / "pilot.joblib"
    pilot_artifact(model)
    scorer = PilotScorer(model)
    with pytest.raises(ValueError, match="complete Git history"):
        scorer.score({"feature_schema_version": FEATURE_SCHEMA, "history_complete": False, "files": []})
    model.write_bytes(model.read_bytes() + b"changed")
    with pytest.raises(ValueError, match="hash"):
        PilotScorer(model)
