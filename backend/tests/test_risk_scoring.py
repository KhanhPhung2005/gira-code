"""FR-07: official risk_score gated by the real-user pilot PASS manifest (stdlib-only module)."""
import hashlib
import json
import math

import pytest

from backend.bugfix_labels import PARAMS_SHA256
from backend.risk_scoring import (A1_AMENDMENT_SHA256, PILOT_PROTOCOL_SHA256, POLICY, POLICY_A1, REASON_DISABLED,
                                  REASON_OUT_OF_SCOPE, EnablementError, attach, load_enablement)


def write_pass(folder, **override):
    result = {"verdict": "PASS", "gates": {"A_agreement": True, "B_retro_H1_H3": True}}
    result.update(override.pop("result", {}))
    (folder / "pilot_result.json").write_text(json.dumps(result), encoding="utf-8")
    digest = hashlib.sha256((folder / "pilot_result.json").read_bytes()).hexdigest()
    manifest = {"kind": "gira-risk-score-enablement-v1", "verdict": "PASS", "model": "gira-defect-probability-v5",
                "params_sha256": PARAMS_SHA256, "protocol_sha256": PILOT_PROTOCOL_SHA256, "result_sha256": digest,
                "repos": 3, "created_at": "2026-11-19T00:00:00+00:00", **override}
    path = folder / "risk_score_enablement.json"
    path.write_text(json.dumps(manifest), encoding="utf-8")
    return path


def test_valid_pass_manifest_is_accepted(tmp_path):
    enablement = load_enablement(write_pass(tmp_path))
    meta = enablement.metadata()
    assert meta["enabled"] is True and meta["params_sha256"] == PARAMS_SHA256
    assert meta["pilot_protocol_sha256"] == PILOT_PROTOCOL_SHA256 and meta["pilot_repos"] == 3
    assert len(meta["enablement_sha256"]) == 64


@pytest.mark.parametrize("override", [
    {"kind": "something-else"}, {"verdict": "AGREEMENT_ONLY"}, {"params_sha256": "0" * 64},
    {"protocol_sha256": "0" * 64}, {"result_sha256": "0" * 64}, {"repos": 2}, {"model": "rank_v6"},
    {"result": {"verdict": "FAIL"}}, {"result": {"gates": {"A_agreement": True, "B_retro_H1_H3": False}}},
])
def test_anything_but_a_verified_pass_is_rejected(tmp_path, override):
    with pytest.raises(EnablementError):
        load_enablement(write_pass(tmp_path, **override))


A1 = {"amendment": "A1", "amendment_sha256": A1_AMENDMENT_SHA256, "label_mode": "research"}


def test_original_pass_is_a_push_label_policy(tmp_path):
    meta = load_enablement(write_pass(tmp_path)).metadata()
    assert meta["policy"] == POLICY and meta["pilot_amendment"] is None and meta["label_mode"] == "push"


def test_amendment_a1_pass_is_accepted_with_its_own_policy(tmp_path):
    meta = load_enablement(write_pass(tmp_path, result={"amendment": "A1"}, **A1)).metadata()
    assert meta["policy"] == POLICY_A1 and meta["pilot_amendment"] == "A1" and meta["label_mode"] == "research"
    assert meta["pilot_amendment_sha256"] == A1_AMENDMENT_SHA256 and meta["pilot_protocol_sha256"] == PILOT_PROTOCOL_SHA256


@pytest.mark.parametrize("override", [
    {**A1, "amendment_sha256": "0" * 64, "result": {"amendment": "A1"}},      # amendment text changed
    {**A1, "label_mode": "push", "result": {"amendment": "A1"}},              # A1 is research labels only
    {**A1, "amendment": "A2", "result": {"amendment": "A2"}},                 # unknown amendment
    {"amendment_sha256": A1_AMENDMENT_SHA256},                               # amendment fields without a name
    {"label_mode": "research"},
    {**A1},                                                                  # result does not record A1
    {"result": {"amendment": "A1"}},                                         # A1 result under an original manifest
])
def test_modified_or_inconsistent_amendments_are_rejected(tmp_path, override):
    with pytest.raises(EnablementError):
        load_enablement(write_pass(tmp_path, **override))


def test_missing_or_broken_files_are_rejected(tmp_path):
    with pytest.raises(EnablementError):
        load_enablement(tmp_path / "nope.json")
    path = write_pass(tmp_path)
    (tmp_path / "pilot_result.json").unlink()
    with pytest.raises(EnablementError):
        load_enablement(path)
    path.write_text("{not json", encoding="utf-8")
    with pytest.raises(EnablementError):
        load_enablement(path)


PROB = {"model": "gira-defect-probability-v5", "files": [
    {"path": "pkg/a.py", "probability": 0.3, "interval90": [0.1, 0.5]},
    {"path": "pkg/b.py", "probability": 0.05, "interval90": [0.01, 0.2]}]}
PATHS = ["pkg/a.py", "pkg/b.py", "tests/test_a.py", "setup.py"]


def test_disabled_keeps_risk_score_null_with_reasons():
    out = attach(PROB, PATHS, None)
    assert out["official_risk_score_enabled"] is False
    assert out["risk_score"] == {"policy": "risk-score-v5-pilot-2026-11-19", "enabled": False, "reason": REASON_DISABLED}
    assert all(f["risk_score"] is None and f["risk_score_reason"] == REASON_DISABLED for f in out["files"])
    assert [u["path"] for u in out["unscored_files"]] == ["setup.py", "tests/test_a.py"]
    assert all(u["risk_score"] is None and u["risk_score_reason"] == REASON_OUT_OF_SCOPE for u in out["unscored_files"])
    assert PROB["files"][0].get("risk_score", "absent") == "absent"  # input not mutated


def test_enabled_fills_risk_score_with_the_v5_probability(tmp_path):
    out = attach(PROB, PATHS, load_enablement(write_pass(tmp_path)))
    assert out["official_risk_score_enabled"] is True and out["risk_score"]["enabled"] is True
    assert [f["risk_score"] for f in out["files"]] == [0.3, 0.05]
    assert all(f["risk_score_reason"] is None for f in out["files"])
    assert len(out["unscored_files"]) == 2


@pytest.mark.parametrize("bad", [math.nan, math.inf, -0.01, 1.01, True, "0.3", None])
def test_non_finite_or_out_of_range_scores_are_refused(bad):
    broken = {**PROB, "files": [{**PROB["files"][0], "probability": bad}]}
    with pytest.raises(ValueError):
        attach(broken, PATHS, None)
