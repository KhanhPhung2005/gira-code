"""Exploratory, frozen temporal evaluation of reviewed 90-day file labels.

Run `select` before `test`. The select phase never opens the held-out workbook.
"""

import argparse
import json
import math
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from backend.ml.train_pilot import LABELS, sha256, training_recorded_policy
from backend.sprint2_contracts import FEATURE_NAMES, FEATURE_SCHEMA, SCOPED_CLOCK_POLICY


WORKSPACE = Path(__file__).resolve().parents[3]
DATA = WORKSPACE / "datasets"
OUT = WORKSPACE / "outputs" / "ml_pilot"
TRAIN = DATA / "click_2023-06-30_reviewed_scoped_clock_v2_90d_pilot.xlsx"
VALIDATION = DATA / "jinja_25_mau_label_review_scoped_clock_v2_90d_pilot.xlsx"
TEST = DATA / "underthesea_189_reviewed_scoped_clock_v2_90d_pilot.xlsx"
SELECTION = OUT / "temporal_90d_selection.json"
REPORT = OUT / "temporal_90d_test.json"
MODEL = OUT / "temporal_90d_selected_exploratory.joblib"
BUDGET = 0.20
LABEL_POLICY = "bug-fix-in-horizon-90d-v1"
MODEL_ORDER = ("dummy", "churn", "logistic_regression", "random_forest")


def load_reviewed(path: Path) -> tuple[pd.DataFrame, dict]:
    data = pd.read_excel(path, sheet_name="Features v3")
    required = set(FEATURE_NAMES) | {
        "sample_id", "repo", "file_path", "snapshot_utc", "snapshot_sha",
        "feature_schema_version", "history_complete", "history_policy",
        "label_policy_version", "label_status", "review_decision", "train_eligible",
    }
    missing = required - set(data)
    if missing:
        raise ValueError(f"{path.name}: missing {sorted(missing)}")
    if data.sample_id.isna().any() or not data.sample_id.is_unique:
        raise ValueError(f"{path.name}: missing/duplicate sample_id")
    if not data.feature_schema_version.eq(FEATURE_SCHEMA).all():
        raise ValueError(f"{path.name}: mixed feature schema")
    if not data.history_policy.eq(SCOPED_CLOCK_POLICY).all():
        raise ValueError(f"{path.name}: wrong history policy")
    if not data.label_policy_version.eq(LABEL_POLICY).all():
        raise ValueError(f"{path.name}: wrong label policy")
    if data.loc[data.train_eligible.eq(True), "label_status"].isin(LABELS).eq(False).any():
        raise ValueError(f"{path.name}: eligible UNKNOWN or invalid label")
    if data.loc[data.train_eligible.eq(True), "review_decision"].ne("APPROVED").any():
        raise ValueError(f"{path.name}: eligible row without review")
    rows = data.loc[data.train_eligible.eq(True) & data.label_status.isin(LABELS)].copy()
    if not rows.history_complete.eq(True).all():
        raise ValueError(f"{path.name}: incomplete history")
    if training_recorded_policy(rows, "history_policy") != SCOPED_CLOCK_POLICY:
        raise ValueError(f"{path.name}: missing history policy")
    if training_recorded_policy(rows, "label_policy_version") != LABEL_POLICY:
        raise ValueError(f"{path.name}: missing label policy")
    rows["snapshot_time"] = pd.to_datetime(rows.snapshot_utc, utc=True)
    if rows.snapshot_time.isna().any():
        raise ValueError(f"{path.name}: missing snapshot timestamp")
    rows[list(FEATURE_NAMES)] = rows[list(FEATURE_NAMES)].apply(pd.to_numeric, errors="raise")
    return rows, {"path": str(path.resolve()), "sha256": sha256(path), "all_rows": len(data), "eligible_rows": len(rows)}


def deduplicate_latest(rows: pd.DataFrame) -> tuple[pd.DataFrame, list[str]]:
    """One held-out observation per repository/file lineage, latest eligible snapshot."""
    sorted_rows = rows.sort_values(["snapshot_time", "sample_id"])
    kept = sorted_rows.drop_duplicates(["repo", "file_path"], keep="last")
    removed = sorted(set(rows.sample_id) - set(kept.sample_id))
    return kept.sort_values("sample_id").reset_index(drop=True), removed


def check_split(train: pd.DataFrame, val: pd.DataFrame, test: pd.DataFrame | None = None) -> None:
    splits = [train, val] + ([test] if test is not None else [])
    for name, rows in zip(("train", "validation", "test"), splits):
        counts = rows.label_status.value_counts()
        if any(counts.get(label, 0) < 5 for label in LABELS):
            raise ValueError(f"{name}: need at least five of each label")
    for earlier, later in zip(splits, splits[1:]):
        if earlier.snapshot_time.max() >= later.snapshot_time.min():
            raise ValueError("Snapshots must be strictly ordered by time")
    keys = [set(zip(rows.repo, rows.file_path)) for rows in splits]
    if any(keys[i] & keys[j] for i in range(len(keys)) for j in range(i + 1, len(keys))):
        raise ValueError("Repository/file lineage overlaps between splits")


def estimator(name: str):
    if name == "dummy":
        return make_pipeline(SimpleImputer(strategy="median", keep_empty_features=True),
                             DummyClassifier(strategy="prior"))
    if name == "churn":
        return None  # deterministic raw-churn ranking, no label fit
    if name == "logistic_regression":
        return make_pipeline(
            SimpleImputer(strategy="median", add_indicator=True, keep_empty_features=True),
            StandardScaler(), LogisticRegression(max_iter=2000, class_weight="balanced", random_state=42))
    if name == "random_forest":
        return make_pipeline(
            SimpleImputer(strategy="median", add_indicator=True, keep_empty_features=True),
            RandomForestClassifier(n_estimators=300, min_samples_leaf=2,
                                   class_weight="balanced_subsample", random_state=42, n_jobs=1))
    raise ValueError(name)


def predictions(name: str, train: pd.DataFrame, target: pd.DataFrame):
    if name == "churn":
        # Impute from training only; preserve raw ranking and ties.
        fill = float(train.churn.median())
        if not np.isfinite(fill):
            raise ValueError("Training churn has no observed values")
        return target.churn.fillna(fill).to_numpy(dtype=float), {"churn_median": fill}
    model = estimator(name)
    model.fit(train[list(FEATURE_NAMES)], train.label_status.eq("POSITIVE").astype(int))
    score = model.predict_proba(target[list(FEATURE_NAMES)])[:, 1]
    return score, model


def metrics(rows: pd.DataFrame, scores: np.ndarray) -> dict:
    y = rows.label_status.eq("POSITIVE").to_numpy(dtype=int)
    n = len(y)
    k = math.ceil(n * BUDGET)
    scores = np.asarray(scores, dtype=float)
    if not np.isfinite(scores).all():
        raise ValueError("Nonfinite model scores")
    threshold = np.sort(scores)[-k]
    higher = scores > threshold
    tied = scores == threshold
    tie_slots = k - int(higher.sum())
    expected_hits = y[higher].sum() + tie_slots * y[tied].mean()
    return {
        "rows": n, "positive": int(y.sum()), "negative": int(n - y.sum()),
        "prevalence": float(y.mean()), "average_precision": float(average_precision_score(y, scores)),
        "review_budget_fraction": BUDGET, "review_budget_rows": k,
        "recall_at_budget": float(expected_hits / y.sum()),
        "recall_tie_rule": "expected recall under uniform tie-breaking at cutoff",
    }


def bootstrap_ap(rows: pd.DataFrame, scores: np.ndarray, repeats: int = 500) -> list[float]:
    y = rows.label_status.eq("POSITIVE").to_numpy(dtype=int)
    rng = np.random.default_rng(42)
    positives = np.flatnonzero(y)
    negatives = np.flatnonzero(1 - y)
    samples = []
    for _ in range(repeats):
        ix = np.concatenate((rng.choice(positives, len(positives), replace=True),
                             rng.choice(negatives, len(negatives), replace=True)))
        samples.append(average_precision_score(y[ix], np.asarray(scores)[ix]))
    return [float(x) for x in np.quantile(samples, [0.025, 0.975])]


def select() -> None:
    train, train_source = load_reviewed(TRAIN)
    val, val_source = load_reviewed(VALIDATION)
    check_split(train, val)
    results = {}
    for name in MODEL_ORDER:
        scores, _ = predictions(name, train, val)
        results[name] = metrics(val, scores)
    chosen = max(MODEL_ORDER, key=lambda name: (results[name]["average_precision"],
                                                 results[name]["recall_at_budget"]))
    record = {
        "status": "validation_selection_frozen", "target": "bug_fix_in_horizon_90_days",
        "sources": {"train": train_source, "validation": val_source},
        "feature_names": list(FEATURE_NAMES), "feature_schema_version": FEATURE_SCHEMA,
        "history_policy": SCOPED_CLOCK_POLICY, "label_policy_version": LABEL_POLICY,
        "seed": 42, "review_budget_fraction": BUDGET, "models": list(MODEL_ORDER),
        "selection_rule": "highest validation AP; tie: recall@20%; final tie: model order",
        "validation": results, "selected_model": chosen,
        "limitation": "Only one small Click training snapshot and one Jinja validation snapshot; no test results used in selection.",
    }
    SELECTION.parent.mkdir(parents=True, exist_ok=True)
    SELECTION.write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"selection": str(SELECTION), "selected_model": chosen, "validation": results}, indent=2))


def test() -> None:
    frozen = json.loads(SELECTION.read_text(encoding="utf-8"))
    if frozen["status"] != "validation_selection_frozen" or frozen["models"] != list(MODEL_ORDER):
        raise ValueError("Invalid frozen selection")
    train, train_source = load_reviewed(TRAIN)
    val, val_source = load_reviewed(VALIDATION)
    if frozen["sources"]["train"] != train_source or frozen["sources"]["validation"] != val_source:
        raise ValueError("Train/validation source changed since selection")
    heldout, test_source = load_reviewed(TEST)
    heldout, duplicates = deduplicate_latest(heldout)
    check_split(train, val, heldout)
    fit = pd.concat((train, val), ignore_index=True)
    results = {}
    selected_fitted = None
    for name in MODEL_ORDER:
        scores, fitted = predictions(name, fit, heldout)
        results[name] = {**metrics(heldout, scores), "ap_stratified_bootstrap_95pct": bootstrap_ap(heldout, scores)}
        if name == frozen["selected_model"]:
            selected_fitted = fitted
    report = {
        "status": "exploratory_temporal_pilot", "selection_sha256": sha256(SELECTION),
        "selected_model_from_validation": frozen["selected_model"],
        "sources": {**frozen["sources"], "test": test_source},
        "excluded_repeat_sample_ids": duplicates,
        "refit_rows": len(fit), "heldout": results,
        "limitation": "Small, repository-confounded samples; five held-out positives; bootstrap is descriptive and does not account for repository clustering. Do not enable production API risk scores.",
    }
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    joblib.dump({"model_name": frozen["selected_model"], "model": selected_fitted,
                 "feature_names": list(FEATURE_NAMES), "status": report["status"],
                 "selection_sha256": report["selection_sha256"]}, MODEL)
    report["model_path"] = str(MODEL)
    report["model_sha256"] = sha256(MODEL)
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("phase", choices=("select", "test"))
    args = parser.parse_args()
    (select if args.phase == "select" else test)()


if __name__ == "__main__":
    main()
