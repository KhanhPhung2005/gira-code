"""PB-G04: rule-based function priority and file explanation evidence/warnings."""
from backend.function_pages import function_page
from backend.function_priority import PRIORITY_POLICY, with_priority
from backend.review_priority import review_priority


def fn(path, name, complexity, eligibility="eligible"):
    return {"file_path": path, "qualified_name": name, "raw_complexity": complexity, "eligibility": eligibility,
            "priority_percentile": None}


def test_function_percentile_is_share_at_or_below_and_ties_share_a_value():
    items = with_priority([fn("a.py", "low", 1), fn("a.py", "tie1", 3), fn("b.py", "tie2", 3), fn("b.py", "top", 9)])
    got = {i["qualified_name"]: i["priority_percentile"] for i in items}
    assert got == {"low": 0.25, "tie1": 0.75, "tie2": 0.75, "top": 1.0}


def test_ineligible_and_empty_inputs_stay_null():
    items = with_priority([fn("a.py", "x", None, "ineligible"), fn("a.py", "y", 2)])
    assert items[0]["priority_percentile"] is None and items[1]["priority_percentile"] == 1.0
    assert with_priority([]) == []


def test_function_priority_is_pure():
    source = [fn("a.py", "f", 2)]
    with_priority(source)
    assert source[0]["priority_percentile"] is None


def test_file_explanations_report_position_and_missing_churn_warning():
    files = [
        {"path": "hot.py", "churn": 900, "touching_commits": 40, "contributor_count": 6, "recency_days": 1.0, "missing_flags": {}},
        {"path": "mid.py", "churn": 100, "touching_commits": 10, "contributor_count": 2, "recency_days": 30.0, "missing_flags": {}},
        {"path": "cold.py", "churn": 5, "touching_commits": 1, "contributor_count": 1, "recency_days": 400.0, "missing_flags": {}},
        {"path": "gap.py", "churn": None, "touching_commits": None, "contributor_count": None, "recency_days": None,
         "missing_flags": {"churn": "SHALLOW_HISTORY", "touching_commits": "SHALLOW_HISTORY",
                           "contributor_count": "SHALLOW_HISTORY", "recency_days": "SHALLOW_HISTORY"}},
    ]
    out = review_priority({"history_complete": True, "files": files})
    rows = {r["path"]: r for r in out["files"]}
    hot = {e["name"]: e for e in rows["hot.py"]["evidence"]}
    assert hot["churn"]["share_exceeded"] == 1.0 and hot["recency_days"]["share_exceeded"] == 1.0
    cold = {e["name"]: e for e in rows["cold.py"]["evidence"]}
    assert cold["churn"]["share_exceeded"] == 0.0
    gap = rows["gap.py"]
    assert gap["warnings"] == [{"code": "CHURN_MISSING_RANKED_AT_MEAN", "reason": "SHALLOW_HISTORY"}]
    assert all(e["value"] is None and e["missing_reason"] == "SHALLOW_HISTORY" for e in gap["evidence"])
    assert out["missing_churn_files"] == 1 and out["ranking_basis"] == "churn"
    assert rows["hot.py"]["warnings"] == []


def test_equal_churn_and_missing_time_features_are_warned():
    files = [{"path": "a.py", "churn": 3, "recency_days": None, "missing_flags": {"recency_days": "NON_MONOTONIC_FILE_HISTORY"}},
             {"path": "b.py", "churn": 3, "recency_days": 2.0, "missing_flags": {}}]
    rows = {r["path"]: r for r in review_priority({"history_complete": True, "files": files})["files"]}
    assert {w["code"] for w in rows["a.py"]["warnings"]} == {"CHURN_NOT_DISCRIMINATIVE", "TIME_FEATURES_MISSING"}


def test_function_pages_carry_scan_wide_percentiles_and_policy():
    files = []
    for i, path in enumerate(("a.py", "b.py")):
        files.append({"path": path, "function_analysis_status": "completed", "missing_flags": {},
                      "functions": [{"file_path": path, "qualified_name": f"f{j}", "definition_index": 1,
                                     "start_line": j + 1, "end_line": j + 1, "raw_complexity": 1 + i * 2 + j,
                                     "priority_percentile": None, "eligibility": "eligible", "reason": None,
                                     "function_policy_version": "python-ast-decisions-v1",
                                     "evidence": [{"name": "raw_complexity", "value": 1 + i * 2 + j,
                                                   "unit": "decision_count_plus_one",
                                                   "definition_version": "python-ast-decisions-v1",
                                                   "source_kind": "static_analysis", "source_revision": "a" * 40,
                                                   "window": None}]} for j in range(2)]})
    report = {"scan_id": "00000000-0000-4000-8000-000000000001", "full_commit_hash": "a" * 40, "files": files, "warnings": []}
    first = function_page(report, 2, None, "secret")
    second = function_page(report, 2, first["next_cursor"], "secret")
    assert first["priority_policy"] == PRIORITY_POLICY
    values = [i["priority_percentile"] for i in first["items"] + second["items"]]
    assert values == [0.25, 0.5, 0.75, 1.0]
