import pandas as pd
import pytest

from backend.ml.train_pilot import training_history_policy


def test_legacy_workbook_policy_is_unrecorded():
    assert training_history_policy(pd.DataFrame({"sample_id": ["a", "b"]})) is None


def test_versioned_training_rows_use_one_policy():
    rows = pd.DataFrame({"history_policy": ["first-parent-rename50-scoped-clock-v2"] * 2})
    assert training_history_policy(rows) == "first-parent-rename50-scoped-clock-v2"


@pytest.mark.parametrize("policies", [
    ["first-parent-rename50-v1", "first-parent-rename50-scoped-clock-v2"],
    [None, "first-parent-rename50-scoped-clock-v2"],
])
def test_training_rejects_mixed_history_policies(policies):
    with pytest.raises(ValueError, match="one common history_policy"):
        training_history_policy(pd.DataFrame({"history_policy": policies}))
