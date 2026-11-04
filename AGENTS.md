## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- When graphify-out/graph.json exists and `graphify` is available, query it for broad codebase relationships. Inspect the actual source before editing or concluding; graph output may be stale or incomplete. On Phụng's current machine the executable is `D:\CAPSTONE\.tools\bin\graphify.exe`.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` when available to keep the graph current (AST-only, no API cost).
- `graphify-out/` is local generated output and is ignored by Git in this project.

## GIRA delivery

- Before changing GIRA source, read `D:\CAPSTONE\GIRA_IMPLEMENTATION_PLAN.md`, `GIRA_CHECKLIST.md`, `GIRA_WORKLOG.md`, the analysis/design pack index at `GIRA_Tai_lieu_2026-10-12_da_sua\README.md`, and the relevant original sections. For a whole-sprint request, read the full analysis/design/BE/FE/ML/QA/roadmap pack before coding; the user's revised six-sprint schedule starts 05/10/2026. Treat older dates and proposed decisions as requiring reconciliation, never as proof of completion.
- Preserve existing uncommitted work. Log `Start`, meaningful progress and `Stop` under the corresponding CK item in the parent worklog. Mark Done only with acceptance evidence and required human review. After a finished function, update `D:\CAPSTONE\GIRA_LEARNING_NOTES.md`.
- A request to complete a sprint authorizes the related local analysis, implementation, tests and documentation. Work through all feasible tasks in that sprint, then report completed, partial and blocked items with evidence. Do not fabricate missing mentor decisions, data labels, test results or approvals. Do not automatically push, merge, publish or change remote Jira.
- Use the project skills in `.codex/skills/`: `$gira-stage` for an end-to-end sprint, `$gira-design` before substantial GIRA code, `$gira-data-gate` for labels/train readiness, `$gira-code-review` for audit, and `$gira-report` for the final handoff.
