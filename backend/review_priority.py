"""Review priority: flag the top 20% of files *within one scan* (CK-015/016).

Evidence (outputs/ml_pilot/gira_risk_score_v2_2026-11-13 and _v3_2026-11-13):
- Calibrated probabilities FAILED the holdout gates (v2: ECE 0.20, flag rate 43%;
  v3: Brier worse than prevalence, per-repo error 0.108). Do not show a probability.
- Within-repo ranking PASSED on both holdouts (recall@20%: v2 0.583, v3 0.333, random 0.20).
  For one repository the frozen v3 Logistic Regression orders files exactly by
  z_churn = (log1p(churn) - repo mean) / repo std, because repo-level terms are constant.

Holdout v6 (2026-11-18, 1,499 files, 87 positives, 10 repos with positives): the same churn rule found
58.6% of the files later fixed when flagging 20%, against 20.3% expected from random review
(difference +0.383, repo bootstrap 95% CI [+0.280, +0.544]; exact hypergeometric P = 7.6e-17).
That comparison was made after scoring and was not preregistered
(outputs/ml_pilot/gira_holdout_v6_2026-11-17/reports/churn_vs_random_v6_posthoc.json), so the status
says "evaluated", not "validated". The learned rankers rank_v6/rank_v6_szz are not used (verdict FAIL_KEEP_CHURN).

So this module is deterministic, needs no pickle/scikit-learn, and never sets risk_score.
"""
import math

POLICY = "within_repo_top20_log_churn_v3"
STATUS = "evaluated_ranking_holdout_v6"
BUDGET = 0.20
MODEL_REFERENCE = "gira_risk_v3_frozen.joblib sha256 6ada2a61d906 (ranking term only)"
EVIDENCE = {"v2_holdout_recall_at_20pct": 0.583, "v3_holdout_recall_at_20pct": 0.333,
            "v6_holdout_recall_at_20pct": 0.586, "v6_random_expected_recall": 0.203,
            "v6_difference_ci95": [0.280, 0.544], "v6_comparison_preregistered": False,
            "random_recall": 0.20, "probability_gates": "failed"}


class ReviewPriorityError(ValueError):
    def __init__(self, code, message, status_code=409):
        super().__init__(message)
        self.code = code
        self.status_code = status_code


def _churn(value):
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ReviewPriorityError("INVALID_REPORT", "File churn must be a number or null.")
    number = float(value)
    if not math.isfinite(number) or number < 0:
        raise ReviewPriorityError("INVALID_REPORT", "File churn must be finite and non-negative.")
    return number


# PB09/PB23: the facts shown next to a file's rank. Percentiles describe the file's position in
# this scan only; they are evidence for the reviewer, not causes of defects.
EXPLAINED_METRICS = (("churn", "higher"), ("touching_commits", "higher"),
                     ("contributor_count", "higher"), ("recency_days", "lower"))


def _known(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _evidence(files):
    """Per file: value and share of other scanned files it exceeds (or is more recent than)."""
    columns = {}
    for name, direction in EXPLAINED_METRICS:
        values = sorted(f[name] for f in files if _known(f.get(name)))
        columns[name] = (direction, values)
    result = []
    for f in files:
        facts = []
        for name, (direction, values) in columns.items():
            value = f.get(name)
            if not _known(value) or not values:
                facts.append({"name": name, "value": None, "share_exceeded": None,
                              "missing_reason": (f.get("missing_flags") or {}).get(name, "MISSING")})
                continue
            if direction == "higher":
                exceeded = sum(v < value for v in values)
            else:
                exceeded = sum(v > value for v in values)
            share = exceeded / (len(values) - 1) if len(values) > 1 else 0.0
            facts.append({"name": name, "value": value, "share_exceeded": round(share, 6), "missing_reason": None})
        result.append(facts)
    return result


def _warnings(item, churn, std):
    flags = item.get("missing_flags") or {}
    out = []
    if churn is None:
        out.append({"code": "CHURN_MISSING_RANKED_AT_MEAN", "reason": flags.get("churn", "MISSING")})
    elif std == 0:
        out.append({"code": "CHURN_NOT_DISCRIMINATIVE", "reason": "ALL_FILES_EQUAL_CHURN"})
    if churn is not None and flags.get("recency_days"):
        out.append({"code": "TIME_FEATURES_MISSING", "reason": flags["recency_days"]})
    return out


def review_priority(report, budget=BUDGET):
    """Return within-scan ranks and the top-`budget` flag for every file. Pure function."""
    if not 0 < budget <= 1:
        raise ValueError("budget must be in (0, 1]")
    if not report.get("history_complete"):
        raise ReviewPriorityError("HISTORY_INCOMPLETE", "Review priority needs complete Git history (no shallow clone).")
    files = report.get("files")
    if not isinstance(files, list):
        raise ReviewPriorityError("INVALID_REPORT", "Report files are missing.")
    paths = [item.get("path") if isinstance(item, dict) else None for item in files]
    if any(not isinstance(p, str) or not p for p in paths) or len(set(paths)) != len(paths):
        raise ReviewPriorityError("INVALID_REPORT", "Invalid or duplicate file paths.")
    churns = [_churn(item.get("churn")) for item in files]
    logs = [math.log1p(c) for c in churns if c is not None]
    mean = sum(logs) / len(logs) if logs else 0.0
    std = math.sqrt(sum((x - mean) ** 2 for x in logs) / len(logs)) if logs else 0.0
    rows = []
    evidence = _evidence(files)
    for item, path, churn, facts in zip(files, paths, churns, evidence):
        # Null churn is imputed to the repository mean (z = 0), as in the frozen v3 model.
        z = 0.0 if churn is None or std == 0 else (math.log1p(churn) - mean) / std
        rows.append({"path": path, "churn": churn, "z_churn": round(z, 6), "evidence": facts,
                     "warnings": _warnings(item, churn, std)})
    rows.sort(key=lambda row: (-row["z_churn"], row["path"]))
    total = len(rows)
    flagged = math.ceil(total * budget) if total else 0
    for rank, row in enumerate(rows, 1):
        row["rank"] = rank
        row["priority"] = "top" if rank <= flagged else "normal"
        row["percentile"] = round(rank / total, 6)
    return {"status": STATUS, "policy": POLICY, "budget": budget, "total": total, "flagged": flagged,
            "official_risk_score_enabled": False, "probability_available": False,
            "model_reference": MODEL_REFERENCE, "evidence": EVIDENCE,
            "ranking_basis": "churn", "explanation_metrics": [name for name, _ in EXPLAINED_METRICS],
            "missing_churn_files": sum(c is None for c in churns), "files": rows}
