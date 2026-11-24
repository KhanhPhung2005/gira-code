"""Experimental ML review ranking with the frozen learning-to-rank model rank_v6 (Path A).

The model (backend/ml/rank_v6.json, SHA-256 pinned) was trained on SZZ bug-fix labels of 20 open-source Python
repositories (szz-fragment-bugfix-90d-v6-r123). For one scan it:
  1. takes three facts per product file: churn, executable_loc and commits_365d (first-parent commits that changed
     the file in the 365 days before the snapshot);
  2. turns each into its percentile rank inside the scan, exactly as in training (log1p, z-score, a missing value
     sits at the scan mean, ties share their average rank);
  3. scores = sum(weight * rank) and orders files by score (higher = review first).

Holdout v6 (1,499 files, 87 positives, 10 repos): recall@20% 0.621 versus 0.586 for the churn rule, difference
+0.034 with 95% CI [-0.022, +0.098]. That is not a proven improvement (verdict FAIL_KEEP_CHURN), so this ranking is
served as EXPERIMENTAL next to the official churn ranking and never replaces it or sets risk_score.

Stdlib only; deterministic.
"""
import hashlib
import json
import math
from pathlib import Path

from backend.bugfix_labels import in_scope

MODEL_PATH = Path(__file__).resolve().parent / "ml" / "rank_v6.json"
MODEL_SHA256 = "7b445a7f916dfa66221765337ac2ec0cb26cdc53183f2d09568b2574786ab241"
STATUS = "experimental_ml_ranking"
POLICY = "rank_v6_within_scan_top20_v1"
BUDGET = 0.20
DAY = 86400
EVIDENCE = {"holdout": "v6", "files": 1499, "positives": 87, "repos_with_positives": 10,
            "recall_at_20pct": 0.621, "churn_recall_at_20pct": 0.586, "delta_vs_churn": 0.034,
            "delta_ci95": [-0.022, 0.098], "verdict": "FAIL_KEEP_CHURN", "random_recall": 0.20}
REASON_OUT_OF_SCOPE = "OUT_OF_SCOPE"


class MlRankingError(ValueError):
    def __init__(self, code, message, status_code=409):
        super().__init__(message)
        self.code = code
        self.status_code = status_code


def load_model(path=MODEL_PATH):
    raw = Path(path).read_bytes().replace(b"\r\n", b"\n")  # tolerate CRLF checkouts
    if hashlib.sha256(raw).hexdigest() != MODEL_SHA256:
        raise MlRankingError("MODEL_CHANGED", "The frozen rank_v6 model does not match its SHA-256.", 500)
    model = json.loads(raw)
    if model.get("features") != ["churn", "executable_loc", "commits_365d"] or set(model["weights"]) != set(model["features"]):
        raise MlRankingError("MODEL_INVALID", "rank_v6 has an unexpected feature list.", 500)
    return model


def commits_365d(file, snapshot_timestamp, commit_times):
    """First-parent commits that changed the file in the 365 days before the snapshot (as in features_v6)."""
    start = snapshot_timestamp - 365 * DAY
    seen = {c["commit"] for c in file.get("changes") or []
            if c["commit"] in commit_times and commit_times[c["commit"]] > start}
    return len(seen)


def _percentile_ranks(values):
    """Training transform: log1p, z-score in the scan, missing -> mean (z = 0), then average-tie percentile rank."""
    logs = [None if v is None else math.log1p(max(float(v), 0.0)) for v in values]
    known = [x for x in logs if x is not None]
    mean = sum(known) / len(known) if known else 0.0
    sd = math.sqrt(sum((x - mean) ** 2 for x in known) / len(known)) if known else 0.0
    sd = sd if sd > 0 else 1.0
    z = [0.0 if x is None else (x - mean) / sd for x in logs]
    order = sorted(range(len(z)), key=lambda i: z[i])
    ranks = [0.0] * len(z)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and z[order[j + 1]] == z[order[i]]:
            j += 1
        for k in range(i, j + 1):
            ranks[order[k]] = (i + j) / 2  # average 0-based position of the tie group
        i = j + 1
    n = len(z)
    return [(r + 1) / n for r in ranks]


def ml_ranking(report, model=None, budget=BUDGET):
    """Rank the scan's product files with rank_v6. Pure function; returns a JSON-ready dict."""
    model = model or load_model()
    if not report.get("history_complete"):
        raise MlRankingError("HISTORY_INCOMPLETE", "ML ranking needs complete Git history (no shallow clone).")
    files = report.get("files")
    if not isinstance(files, list) or not files:
        raise MlRankingError("INVALID_REPORT", "Report files are missing.")
    product = [f for f in files if isinstance(f, dict) and isinstance(f.get("path"), str) and in_scope(f["path"])]
    if len(product) < 3:
        raise MlRankingError("TOO_FEW_FILES", "At least 3 product files are needed for a within-scan ranking.")
    times = {c["commit"]: c["committed_at"] for c in report.get("commits") or [] if c.get("on_first_parent", True)}
    snapshot = report["snapshot_timestamp"]
    raw = {"churn": [f.get("churn") for f in product],
           "executable_loc": [f.get("executable_loc") for f in product],
           "commits_365d": [commits_365d(f, snapshot, times) for f in product]}
    ranks = {name: _percentile_ranks(raw[name]) for name in model["features"]}
    weights = model["weights"]
    rows = []
    for i, f in enumerate(product):
        contributions = {name: weights[name] * ranks[name][i] for name in model["features"]}
        score = sum(contributions.values())
        if not math.isfinite(score):
            raise MlRankingError("SCORE_INVALID", "The model produced a non-finite score.", 500)
        rows.append({"path": f["path"], "score": round(score, 6),
                     "features": {name: raw[name][i] for name in model["features"]},
                     "feature_percentiles": {name: round(ranks[name][i], 6) for name in model["features"]},
                     "contributions": {name: round(v, 6) for name, v in contributions.items()},
                     "missing": sorted(name for name in model["features"] if raw[name][i] is None)})
    rows.sort(key=lambda r: (-r["score"], r["path"]))
    flagged = math.ceil(len(rows) * budget)
    for rank, row in enumerate(rows, 1):
        row["rank"] = rank
        row["priority"] = "top" if rank <= flagged else "normal"
        row["top_factor"] = max(model["features"], key=lambda name: row["contributions"][name])
    scored = {r["path"] for r in rows}
    unscored = [{"path": f["path"], "reason": REASON_OUT_OF_SCOPE} for f in files
                if isinstance(f, dict) and f.get("path") not in scored]
    return {"status": STATUS, "policy": POLICY, "model": model["model"], "model_sha256": MODEL_SHA256,
            "label_policy": model.get("label_policy"), "features": model["features"], "weights": weights,
            "budget": budget, "total": len(rows), "flagged": flagged, "official": False,
            "official_ranking": "within_repo_top20_log_churn_v3", "official_risk_score_enabled": False,
            "evidence": EVIDENCE, "files": rows, "unscored_files": unscored}
