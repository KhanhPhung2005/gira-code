"""Train an unvalidated file-level LR pilot from reviewed feature workbooks.

Run from the repository root with ``python -m backend.ml.train_pilot``.
This command does not evaluate the model or enable API risk scores.
"""

import argparse
import hashlib
import json
from pathlib import Path
import sys

import joblib
import pandas as pd
import sklearn
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from backend.sprint2_contracts import FEATURE_NAMES, FEATURE_SCHEMA


WORKSPACE = Path(__file__).resolve().parents[3]
DEFAULT_CLICK = WORKSPACE / "datasets" / "click_jun27_label_review.xlsx"
DEFAULT_UNDERTHESEA = WORKSPACE / "datasets" / "underthesea_189_reviewed_v3_2026-11-07.xlsx"
DEFAULT_OUTPUT = WORKSPACE / "outputs" / "ml_pilot" / "gira_lr_pilot.joblib"
LABELS = {"POSITIVE", "OBSERVED_NEGATIVE"}


def training_recorded_policy(rows: pd.DataFrame, column: str) -> str | None:
    """Reject a mix of explicitly versioned and legacy eligible rows."""
    if column not in rows:
        return None
    recorded = rows[column].dropna()
    if recorded.empty:
        return None
    if len(recorded) != len(rows) or recorded.nunique() != 1:
        raise ValueError(f"Eligible rows must record one common {column}")
    return str(recorded.iloc[0])


def training_history_policy(rows: pd.DataFrame) -> str | None:
    return training_recorded_policy(rows, "history_policy")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--click", type=Path, default=DEFAULT_CLICK)
    parser.add_argument("--underthesea", type=Path, default=DEFAULT_UNDERTHESEA)
    parser.add_argument("--input", type=Path, action="append",
                        help="Reviewed Features v3 workbook; repeat for multiple inputs. Overrides the two defaults.")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()

    inputs = [path.resolve() for path in (args.input or [args.click, args.underthesea])]
    if len(set(inputs)) != len(inputs):
        parser.error("Input workbooks must be distinct")
    frames = [pd.read_excel(path, sheet_name="Features v3") for path in inputs]
    data = pd.concat(frames, ignore_index=True)
    required = set(FEATURE_NAMES) | {
        "sample_id", "repo", "snapshot_sha", "feature_schema_version",
        "history_complete", "label_status", "review_decision", "train_eligible",
    }
    missing_columns = required - set(data.columns)
    if missing_columns:
        parser.error(f"Missing columns: {sorted(missing_columns)}")
    if data["sample_id"].isna().any() or not data["sample_id"].is_unique:
        parser.error("sample_id must be present and unique across input workbooks")
    if not data["feature_schema_version"].eq(FEATURE_SCHEMA).all():
        parser.error(f"Every row must use feature schema {FEATURE_SCHEMA}")

    eligible = data.loc[
        data["train_eligible"].eq(True)
        & data["review_decision"].eq("APPROVED")
        & data["label_status"].isin(LABELS)
    ].copy()
    if not eligible["history_complete"].eq(True).all():
        parser.error("Eligible rows require complete history")
    try:
        history_policy = training_history_policy(eligible)
        label_policy = training_recorded_policy(eligible, "label_policy_version")
    except ValueError as exc:
        parser.error(str(exc))
    if eligible["label_status"].nunique() != 2:
        parser.error("Both reviewed label classes are required")

    feature_names = list(FEATURE_NAMES)
    features = eligible[feature_names].apply(pd.to_numeric, errors="raise")
    target = eligible["label_status"].eq("POSITIVE").astype(int)
    pipeline = make_pipeline(
        SimpleImputer(strategy="median", add_indicator=True, keep_empty_features=True),
        StandardScaler(),
        LogisticRegression(max_iter=2000, class_weight="balanced"),
    )
    pipeline.fit(features, target)

    output = args.output.resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    manifest = {
        "status": "pilot_not_validated",
        "target": "bug_fix_in_horizon",
        "feature_schema_version": FEATURE_SCHEMA,
        "history_policy": history_policy,
        "label_policy_version": label_policy,
        "feature_names": feature_names,
        "training_rows": len(eligible),
        "positive_rows": int(target.sum()),
        "negative_rows": int((1 - target).sum()),
        "excluded_rows": len(data) - len(eligible),
        "repositories": sorted(eligible["repo"].unique().tolist()),
        "snapshots": sorted(eligible["snapshot_sha"].unique().tolist()),
        "source_sha256": {str(path): sha256(path) for path in inputs},
        "python_version": sys.version.split()[0],
        "sklearn_version": sklearn.__version__,
        "evaluation": "none; no independent temporal test",
    }
    joblib.dump({"pipeline": pipeline, **manifest}, output)
    manifest["artifact_sha256"] = sha256(output)
    output.with_suffix(".manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps({"model": str(output), **manifest}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
