"""Function review priority: a versioned, deterministic rule. It is NOT a model prediction.

PB15/PB23: function priority is kept separate from the file-level ML/statistical ranking.
There are no function-level defect labels, so GIRA does not claim a function is risky; it only
says how complex the function is compared with the other functions of the same scan.

priority_percentile = share of eligible functions in the scan whose raw_complexity is <= this one.
The most complex function gets 1.0; ties share one value. Ineligible functions stay null.
"""
from bisect import bisect_right

PRIORITY_POLICY = "function-complexity-percentile-v1"
HIGH_PRIORITY_AT = 0.90  # UI marks the top 10% of functions in the scan


def with_priority(functions):
    """Return copies of `functions` with priority_percentile filled in. Pure function."""
    values = sorted(fn["raw_complexity"] for fn in functions
                    if fn.get("eligibility") == "eligible" and isinstance(fn.get("raw_complexity"), int))
    total = len(values)
    out = []
    for fn in functions:
        item = dict(fn)
        if total and item.get("eligibility") == "eligible" and isinstance(item.get("raw_complexity"), int):
            item["priority_percentile"] = round(bisect_right(values, item["raw_complexity"]) / total, 6)
        else:
            item["priority_percentile"] = None
        out.append(item)
    return out
