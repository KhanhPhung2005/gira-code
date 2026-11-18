# Sprint 2 extraction policies

Implementation baseline: 2026-10-29; all-history feature update: 2026-10-31; M1-inspired file ratio update: 2026-11-04. These are explicit engineering defaults for team review, not a claim that a mentor has already approved them. Change output-affecting semantics by publishing new extractor/policy/schema versions and updating fixtures.

## Snapshot and history

- Resolve a single revision to a full SHA before submission. The worker receives that SHA, never a moving branch name. Reject non-Git, bare, nested roots, unborn HEAD, invalid refs and option-like revisions.
- Source comes from regular Python blobs in the pinned tree via object IDs. Never import or execute target source. Symlinks, submodules, unsupported paths and configured directories are excluded and reported.
- Metadata includes every reachable commit (subject to a hard limit), hash, parents, author and committer Unix timestamps and original author email. Unreachable branch commits never enter the snapshot. Author email is case-folded; .mailmap is intentionally not applied.
- **Legacy history policy first-parent-rename50-v1 (opt-in since 2026-11-14):** file metrics walk the first-parent lineage. A merge is measured once against its first parent, including conflict-resolution edits. Side-branch commits are recorded in metadata but not counted a second time in metrics. Contributors are authors of these counted first-parent changes, including the merge author; they are not a count of every person who contributed on merged branches.
- Renames use Git similarity >=50%, no copy detection, unlimited rename candidate checking within the scan deadline. Pure renames count as a touch with zero churn. Trace old paths backwards, stop at an add to avoid mixing a deleted/recreated path with an earlier file incarnation. Ambiguous/type-changing history is missing, not invented.
- Feature history includes all reliable first-parent file lineage available at the selected snapshot. There is no 90-day feature cutoff or wall-clock-now input. The proposed 90-day *future label* horizon is a separate research policy and is not implemented by this extractor. `history_scope=all` records this choice. `window_start_timestamp` is the earliest reachable commit timestamp; `in_window` means the commit is available at the snapshot, while only first-parent lineage changes contribute to file features. Former `file-python-s2-v1` reports used a 90-day lookback and must not be compared as if they had the same feature definitions.
- Shallow history and non-monotonic commit times invalidate temporal/history features. Static source can still be analyzed. Values become null with reason flags. Obtain full history before claiming complete historical metrics.
- **Default history policy first-parent-rename50-scoped-clock-v2 (default since 2026-11-14):** Git ancestry, rather than commit wall-clock order, establishes which changes were available at the pinned snapshot; every reachable commit has `in_window=true`. Unrelated parent/child timestamp inversions do not erase another file's count and churn features. A file's change timestamps after the snapshot or reversed along its first-parent lineage make only its `change_frequency`, `file_age_days`, and `recency_days` null with `NON_MONOTONIC_FILE_HISTORY`; its Git numstat counts remain available. Git subprocesses pin `core.autocrlf=false` under v2 so line-ending normalization does not depend on each machine's system/local config; line-ending-only edits can therefore count as churn. `history_complete=true` under this policy means the reachable Git history is not shallow, not that every time feature is present. Inspect per-file missing flags. Since 2026-11-14 this is the default for online scans, because the validated v5 data used it and v1 nulled churn for every file in 3 of 10 public repositories (jsonschema, rich, werkzeug) that contain a single skewed commit; earlier v1 reports keep their recorded policy and cache key, and new scans get a new `configuration_hash`. Record `history_policy` and `configuration_hash` with every training export; do not mix v1 and v2 rows as if feature coverage were identical.
- A repository that exceeds commit/file/source/time limits fails explicitly. It never produces a silently truncated successful report. Config defaults: 10,000 reachable commits; 2,000 eligible Python files; 2 MiB per blob; 200 MiB total eligible source; 120 seconds. Per-blob excess is a flagged skipped source; total excess fails the scan.
- Git subprocesses have timeouts, minimal environment, no global/system config, no prompts, hooks, fsmonitor, textconv, external diff, replacement objects, grafts or lazy network fetch. Temporary output spooling limits in-memory output to 32 MiB per metadata call. This is a local MVP bound, not a hardened sandbox for arbitrary hostile repositories.

## Feature dictionary — file-python-s2-v4

Changed from v3 (2026-11-15, extractor git-python-s2-5): `contributor_count` now credits the authors and co-authors of side-branch commits brought in by a merge, instead of only the merge author. All other features are unchanged. Pilot models trained on v3 rows are rejected by the schema check and must be retrained before use; the v5 defect probability uses only churn and is unaffected.

| Field | Definition | Unit |
|---|---|---|
| added_lines / deleted_lines | Sum of textual numstat changes across all reliable first-parent file lineage at the snapshot | lines |
| churn | added_lines + deleted_lines | lines |
| loc | Physical decoded source lines at the snapshot, including blank/comment lines; empty file = 0 | lines |
| executable_loc | Source lines containing at least one non-whitespace, non-comment Python token; comment-only/blank lines excluded. Multiline string token spans count as source-code lines. | lines |
| relative_churn | M1-inspired file adaptation: `added_lines / executable_loc`. Git numstat's added side includes replacement/new lines; it is the available proxy for the paper's added + changed LOC. This is not exact M1 reproduction. | ratio |
| touching_commits | Distinct counted first-parent commits touching the file in its lifetime; rename is a touch | commits |
| change_frequency | touching_commits / max(file_age_days, 1); one-day floor avoids division by zero for a new file | commits/day |
| contributor_count | Distinct case-folded emails of the people who wrote the counted lifetime changes: the author and `Co-authored-by` trailers of each first-parent commit; for a merge commit, the authors and co-authors of the side-branch commits it brought in that touched the file (current or previous name). The merge author counts only when no side commit touched the file. | people |
| file_age_days | (snapshot time - first observed change of the current incarnation on first-parent lineage) / 86400, following renames | days |
| recency_days | (snapshot time - last observed change on the same lineage) / 86400 | days |
| function_count | Number of named sync/async functions, including nested functions and methods | functions |
| max_complexity | Maximum raw function complexity; no named functions => null / NO_FUNCTIONS | decisions + 1 |

Missing data: every null feature has one nonempty reason in missing_flags. A legitimate zero has no missing flag. If executable_loc is 0, relative_churn is null with `ZERO_EXECUTABLE_LOC`; it is undefined, not zero. If tokenization fails, executable_loc and relative_churn are missing with a reason. Binary/unreliable history is not zero churn. Function parse failure is not zero complexity. No ML score is produced by Sprint 2; risk_score stays null.

This adapts M1 to one Python file at one pinned snapshot. Nagappan–Ball's M1 is binary-level churned LOC / executable LOC between two releases, on binaries whose defect density is measured. GIRA does not currently map files to binaries, distinguish added from modified lines beyond Git's new-side numstat, or have the paper's binary-level defect-density target. Do not label this feature as exact/reproduced M1 or compare its values directly with the paper.

Training and inference both call extraction.extract and sprint2_contracts.feature_vector. extraction.dataset_rows exports identical feature names/types/values and missing flags with SHA, schema and configuration hash. It does not infer labels from commit message keywords and does not fit preprocessing or models.

## Function policy — python-ast-decisions-v1

This is a deliberately specified decision-count metric; it is not a claim of exact Radon/McCabe compatibility. Start each named function at 1, then count its own body:

- +1 for each if, conditional expression, for/async-for, while, except handler and assert.
- +number of operands minus 1 for boolean and/or.
- +1 for each comprehension generator and +1 per comprehension filter.
- +1 for each non-wildcard match case, +1 for each case guard. Boolean decisions inside guards are counted separately.
- Nested function/class/lambda bodies do not increase the enclosing function's score. Named nested functions are measured separately. Lambdas do not receive separate records. Decorators/default-argument evaluation is outside the function body's score.
- Qualified names use class scopes and <locals> for nested scopes; duplicate qualified names get a 1-based definition_index in source order.
- Source lines are 1-based inclusive, from def/async def through end_lineno. Decorator lines are outside this range.
- Detect source encoding using Python's encoding-cookie/BOM rules. Binary, unsupported encoding, syntax errors, excessive size and recursion failures receive reason flags. Never execute source.
- priority_percentile is filled by the rule `function-complexity-percentile-v1` (since 2026-11-14): the share of eligible functions in the same scan whose raw complexity is <= this function's (ties share a value; the most complex gets 1.0; ineligible stays null). The function page carries `priority_policy`. It is a deterministic rule, not an ML prediction, and is independent of the file review-priority ranking.

Sources for parser and Git output semantics: [Python ast](https://docs.python.org/3/library/ast.html), [git diff-tree](https://git-scm.com/docs/git-diff-tree), [git log](https://git-scm.com/docs/git-log). Metric formulas and policy decisions above are GIRA's implementation definitions, not formulas mandated by these references.

## API and persistence

- Start backend.sprint2_api for the canonical v1 API with SQLite and separate paginated functions. The extension defaults to v1. v2 routes retain the embedded report for compatibility; backend.api is the separate legacy RAM-backed service.
- All routes require the per-session bearer token and bind to 127.0.0.1. The service binds exactly one canonical repository root. The extension validates local/trusted workspace and exact canonical root before sending scans; multi-root requires explicit selection.
- Repository ID is UUIDv5 of canonical local path (case-folded on Windows). Moving a repo changes its identity. No remote URL or user account is needed.
- POST /api/v1/scans accepts repository_id, revision, model_id=git-metrics-only, configuration_id=python-sprint2-v2 and reuse_completed. Full configuration is server-owned, loaded at startup from backend/sprint2_config.json if --config is supplied; it is recorded with the scan.
- GET /api/v1/scans/{id}: persisted status. GET .../result: git-report-s2-v4 manifest without embedded functions. GET .../functions: FunctionPageResponse contract, default limit 100/max 500, signed cursor bound to the report and session token; invalid cursor returns 422. Empty completed analysis differs from failed/not-run.
- SQLite stores SHA, schema, configuration/hash, cache identity, original request, status, report (including runtime/extractor/policy metadata) and creation time. Migration 1 is recorded in PRAGMA user_version. Unknown future migration versions are rejected.
- Store the database outside the analyzed repo. One service owns a DB through an OS advisory lock. One Sprint 2 scan at a time per repository. Publish result/status atomically; a failure leaves earlier completed reports intact.
- At startup after acquiring the DB lock, interrupted accepted/running scans become failed with SCAN_INTERRUPTED; they are never marked completed. Starting a new scan is required.
- Cache identity includes repository, full SHA, full config, feature schema, extractor version, Python/Git runtime and shallow boundary. Dirty state and whether workspace HEAD differs are respected. Restart can reuse a completed scan. A cache hit preserves the original request/revision provenance of that saved report.
- Client Cancel stops waiting; it does not kill the worker. Worker timeout is bounded independently. Manual visual acceptance in a VS Code Extension Development Host remains a team acceptance step.

## Compatibility and remaining acceptance

Tested locally with Python 3.14.3, the existing requirements-api-test.lock.txt, Git on Windows and the extension's locked TypeScript dependencies. Runtime is included in output; Python grammar differences can affect parsing, so compare like runtimes when reviewing evidence. The existing Dockerfile is the legacy scanner image, not the Sprint 2 service launcher.

Code and automated evidence do not substitute for peer review, mentor confirmation of provisional research windows, approved team policy or merge into the delivery branch. No Jira status is automatically changed by this implementation.

Merged implementation 2026-11-01: feature schema file-python-s2-v2/history_scope=all; extractor git-python-s2-3 combines develop history semantics with precise parse-failure classification. Internal report was git-report-s2-v2; public v1 manifest used git-report-s2-v3. On 2026-11-04, the M1-inspired file feature definition changed: feature schema is file-python-s2-v4, extractor git-python-s2-5, internal report git-report-s2-v3, public manifest git-report-s2-v4. These schema revisions do not change the HTTP route version. Prior extractor reports require a new scan for the current public contract (409 RESCAN_REQUIRED).
