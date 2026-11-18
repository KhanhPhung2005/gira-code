import numpy as np
import pandas as pd
import pytest

from backend.ml.evaluate_temporal import check_split, deduplicate_latest, metrics


def frame(repo, times, paths, labels):
    return pd.DataFrame({
        "sample_id": [f"{repo}-{i}" for i in range(len(times))],
        "repo": repo, "snapshot_time": pd.to_datetime(times, utc=True),
        "file_path": paths, "label_status": labels,
    })


def test_tied_constant_baseline_has_expected_budget_recall():
    rows = frame("x", ["2023-01-01"] * 10, [str(i) for i in range(10)],
                 ["POSITIVE"] * 5 + ["OBSERVED_NEGATIVE"] * 5)
    result = metrics(rows, np.ones(10))
    assert result["review_budget_rows"] == 2
    assert result["recall_at_budget"] == pytest.approx(0.2)
    assert result["average_precision"] == pytest.approx(0.5)


def test_latest_snapshot_kept_for_same_file():
    rows = frame("x", ["2023-01-01", "2023-02-01"], ["a.py", "a.py"],
                 ["POSITIVE", "OBSERVED_NEGATIVE"])
    kept, removed = deduplicate_latest(rows)
    assert kept.sample_id.tolist() == ["x-1"]
    assert removed == ["x-0"]


def test_temporal_split_rejects_lineage_overlap():
    train = frame("x", ["2023-01-01"] * 10, [str(i) for i in range(10)],
                  ["POSITIVE"] * 5 + ["OBSERVED_NEGATIVE"] * 5)
    val = frame("x", ["2024-01-01"] * 10, [str(i) for i in range(10)],
                ["POSITIVE"] * 5 + ["OBSERVED_NEGATIVE"] * 5)
    with pytest.raises(ValueError, match="lineage overlaps"):
        check_split(train, val)
