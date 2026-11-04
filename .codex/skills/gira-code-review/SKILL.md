---
name: gira-code-review
description: Review a GIRA implementation slice or completed sprint for correctness, security, performance, contract drift and test gaps, with file/line evidence and severity.
---

# GIRA code review

Use the user's requested scope, current diff, actual source, tests, contracts and relevant design. Preserve uncommitted changes from other contributors. For a broad review, inspect BE, extension/webview, persistence, data extraction and ML boundaries; use Graphify as a map when available, then inspect the real lines.

Prioritize reproducible findings: location, trigger/impact, severity (Cao/Trung bình/Thấp), and smallest safe remedy. Check local path and token validation, subprocess bounds, SQL/HTML injection where applicable, stale results, history leakage, missing-value semantics, schema/version compatibility, untrusted model artifacts and data logging. For performance, identify the input size or lifecycle that causes the bottleneck. Do not report speculative issues as confirmed defects.

Run targeted existing checks only where they resolve a real risk. If asked to fix, implement within the authorized scope, rerun relevant checks and review the diff again. End with findings first; explicitly distinguish verified behavior, untested areas and any release blocker. Feed actionable gaps into CK/worklog rather than declaring sprint Done based on a green test count alone.
