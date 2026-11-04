---
name: gira-data-gate
description: Audit GIRA file-at-commit training data, three-way defect labels, evidence, temporal leakage and train readiness for CK-015/016. Use for dataset labeling or ML training decisions.
---

# GIRA data and model gate

Start with `D:\CAPSTONE\GIRA_NOI_DUNG_CAN_CHUAN_BI_DE_TRAIN.md`, the relevant design chapter `07_Features_labels_ML.md`, CK-002/015/016/022, and the current feature/label files. Confirm target and horizon with recorded mentor/team decisions; `H=90` days is still a pilot unless approved.

Unit of analysis: one Python file at one full snapshot SHA. Derive features only from history and blobs available at or before the snapshot. For a `POSITIVE` candidate, connect an issue/PR to the actual fix, confirm the file/hunk and fix date inside the future horizon, and show the defect already existed at the snapshot. A commit message containing “fix” alone is insufficient. For `OBSERVED_NEGATIVE`, document mature follow-up and source coverage; this means no qualifying fix observed, not proof of bug-free code. Keep `UNKNOWN` when evidence, lineage, coverage or maturity is inadequate; exclude it from supervised fit and metrics.

Keep immutable sample ID, repo, snapshot SHA/time, feature schema/config hash, label policy version, evidence URL/SHA, reviewer decision and reason. Audit a sample of negatives and every positive candidate with a second reviewer. Never flip `train_eligible` merely to obtain enough rows or force a class balance.

Before training, check multiple snapshots/repos, enough reviewed examples of both classes to support a separate temporal test, no leakage across time/file lineage, train-only preprocessing, baseline comparisons, and clear model-card limitations. If the gate fails, produce an evidence-based gap list and do not claim an approved model. Security/performance/business-logic/old-framework labels are separate targets and need their own evidence policy.
