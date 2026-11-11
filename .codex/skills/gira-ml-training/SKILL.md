---
name: gira-ml-training
description: Prepare, train, or evaluate GIRA file-level defect prediction from reviewed feature and label datasets for CK-015/016. Use for ML training, retraining, train-readiness, or temporal evaluation; not for ordinary Backend or extension UI work.
---

# GIRA ML training

Use this skill for the file-at-commit `bug_fix_in_horizon` track. Read the current source and data before choosing a command: `backend/ml/train_pilot.py`, `backend/sprint2_contracts.py`, `backend/extraction.py`, `docs/SPRINT2_POLICIES.md`, the input workbooks, `D:\CAPSTONE\GIRA_NOI_DUNG_CAN_CHUAN_BI_DE_TRAIN.md`, and CK-015/016 in the plan, checklist, and worklog. Apply `$gira-data-gate` to labels, evidence, maturity, coverage, and training eligibility. The 90-day horizon remains a pilot unless a recorded team/mentor decision says otherwise.

## Prepare and gate the data

- Match each row by repository, full snapshot SHA, and file path. Extract features only from blobs and history available at that snapshot; record feature schema, extractor version, configuration hash, source hash, runtime, missing flags, and `history_complete`. Verify the exported paths against the label manifest before joining.
- Use `label_status`, `review_decision`, and `train_eligible` as recorded. Exclude `UNKNOWN`; do not substitute `proposed_label`, fill missing history features with zero, or change approval flags to make a run possible. Check both classes, independent review, follow-up maturity, target/horizon decision, and multiple snapshots/repositories.
- If the gate fails, complete useful preparation and produce a concrete gap report. Preserve the prior model; do not claim a new validated model or display its scores as approved risk. Fix a source or extraction defect with a versioned policy and tests before treating newly available features as comparable to older data.

## Train and evaluate when the evidence permits

- For the existing **fit-only pilot**, inspect `python -m backend.ml.train_pilot --help` and its current two-workbook inputs before running it. Run from the repository root in the recorded ML environment, preferably with a distinct output path. The CLI fits Logistic Regression on reviewed eligible rows and writes a joblib artifact plus manifest; it does **not** make a temporal test or validate performance. Verify row/class counts, schema, source and artifact hashes, runtime, and that the model can be loaded from a trusted local file. Keep its status `pilot_not_validated`.
- For a claimed evaluated model, split by snapshot time before fitting. Keep repeated file lineage from crossing splits; hold out repositories too when claiming transfer to unseen repositories. Fit imputation/scaling/feature selection only on training rows, choose settings on validation rows, and reserve the temporal test until the end. Compare Dummy and churn baselines with LR/RF on the same split. Report class prevalence, AP, recall at a predeclared review budget, missingness, coverage, uncertainty from small samples, and a model card. If a test class is absent, report that the metric is undefined.
- Keep model files outside the source tree with dataset digest, schema/label/split versions, seed, dependencies, and artifact hash. Do not enable official API `risk_score` or change the extension from a training request. Any later pilot inference uses the separate opt-in route and a trusted artifact whose manifest matches the running Backend.

Record exact commands, results, and remaining gate conditions under CK-015/016 in `D:\CAPSTONE\GIRA_WORKLOG.md`. Use `$gira-report` for a short Vietnamese handoff. If portability without Git is requested, inspect `tools/build_ml_pilot_bundle.py`; training from prepared workbooks and re-extracting features from Git have different requirements.
