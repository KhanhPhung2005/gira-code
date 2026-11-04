---
name: gira-stage
description: Complete one specified GIRA sprint or implementation stage end to end from the accepted backlog, including analysis, code, tests, documents, evidence, and a final status report. Use when Phụng asks to do a whole sprint or stage in one request.
---

# GIRA stage

Invocation example: `$gira-stage Sprint 4`. One invocation owns the complete requested stage; do not stop after drafting a plan or finishing the first ticket.

1. Establish the stage from the latest user-approved six-sprint backlog (Sprint 1 starts 05/10/2026) and current repository state. Compare the backlog with `D:\CAPSTONE\GIRA_IMPLEMENTATION_PLAN.md`, `GIRA_CHECKLIST.md`, worklog, relevant docs, and Git diff. Identify every deliverable and its CK/PB owner. Flag conflicting dates or unapproved target/schema decisions.
2. Use `$gira-design` to read the full analysis/design/roadmap pack before code. Inspect Graphify only as a navigation aid; verify source and contracts directly. Form a stage checklist of concrete acceptance evidence and dependencies.
3. Record a `Start` entry under the CK item(s) in `D:\CAPSTONE\GIRA_WORKLOG.md`. Preserve existing uncommitted edits. Implement all feasible stage work in dependency order, with necessary tests/docs; keep moving after a partial item if independent work remains. The user's stage request authorizes local work within that stage.
4. For data/model work, use `$gira-data-gate`; do not train or present model scores until labels, maturity, evidence, split and review gates pass. For meaningful code changes, use `$gira-code-review` before delivery. Rebuild the local Graphify code graph when available.
5. Run relevant checks and inspect the diff. Record exact commands/results, limits, and `Stop` or `Progress` in the worklog. Update `GIRA_LEARNING_NOTES.md` after each finished function. Mark a CK item Done only when its acceptance evidence and required review exist.
6. Use `$gira-report` to deliver a short Vietnamese report: completed, partial, blocked, files, tests, and next handoff. A stage with an external decision still has a complete report and honest open items; never claim that the stage itself passed acceptance without evidence.

Do not auto-push, merge, publish, send Jira messages, or alter remote systems from this command. Ask only for a genuinely missing decision after completing independent authorized work. Never erase or overwrite another person's uncommitted work.
