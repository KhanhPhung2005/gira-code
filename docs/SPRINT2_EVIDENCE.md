# Sprint 2 implementation evidence — 2026-10-29

Owner scope: Ngô Văn Nhật; GIRA-30–40 and GIRA-48. Implementation and automated checks are recorded here. Peer review, manual VS Code UI acceptance and merge into develop remain pending; Jira has not been updated automatically.

Original checkout: D:\CAPSTONE 1\gira-code, main, baseline 77f117baa55bb105ddf6655d61a8f254abebaf45. Existing tracked files were unchanged at the start; .vs/ was untracked. Original sources/docs were read-only during preparation. The final files are copied only after comparing their baseline hashes; modified originals are backed up in the audit workspace. No commit/push is performed.

## Verification environment

- Windows; Python 3.14.3 in a separate verification venv.
- Dependencies installed from the existing requirements-api-test.lock.txt; no dependency version bump was required.
- Extension dependencies installed by npm ci using its lockfile.
- Temporary Git repositories and SQLite databases, and loopback services, are used for tests. An initial restricted-environment run could not access loopback; the authorized run passed.

## Recorded checks before final delivery

- Full existing+Sprint 2 backend suite at the first complete run: 92 passed, 1 skipped, 1 warning (35.54s). The skip was Windows symlink privilege; warning was the existing Starlette/httpx TestClient deprecation.
- The subsequent dedicated Sprint 2 suite including actual TypeScript → Uvicorn → Git → SQLite and restart: 17 passed, 1 warning (21.78s).
- Extension suite after adding Sprint 2 report/contract checks: 24 passed, 0 failed, no skipped tests; TypeScript compiled successfully.
- Final validation **in D:\CAPSTONE 1\gira-code** after delivery: full backend **94 passed, 1 skipped, 1 warning in 44.44s**; extension **24 passed, 0 failed, 0 skipped**, TypeScript build passed. Both legacy and v2 real HTTP integration tests ran. The only skip remained Windows symlink privilege; the only warning remained the Starlette/httpx deprecation. Final follow-up edits only adjusted this evidence and README wording.

The fixtures test expected arithmetic, inclusive time windows, earlier SHA/dirty source isolation, rename and delete/recreate lineages, merge first-parent policy, reachable metadata, shallow missing flags, clock skew, binary/encoding/syntax failures, nested/async/duplicate functions, resource limits, invalid roots/revisions, token rejection, SQLite restart/reuse/config invalidation, interrupted jobs, exclusive DB lock, schema snapshots, CLI exports and client HTML escaping.

Existing fixture-routing correction: test_api_prototype.test_shared_fixtures previously routed functions-*.json through ScanResult. It now validates those function fixtures using FunctionPage, retaining validation rather than excluding them.

## Scan of the user's actual existing repository

The new scanner read baseline commit 77f117baa55bb105ddf6655d61a8f254abebaf45 from the actual D: checkout:

- 30 reachable commits.
- 9 Python files, 106 named functions.
- history_complete=true, no warnings.
- Report and offline feature rows were written outside the analyzed repo.

This report covers the committed baseline, not new uncommitted implementation files. Commit the delivered changes on a feature branch and rescan that SHA to include them.

## Team acceptance

- Phụng: review feature definitions, default lookback, missing-data handling and shared training export. No labels or ML models are fabricated here.
- Dương: review v2 client/report and perform the manual VS Code walkthrough in SPRINT2_NHAT_GUIDE_VI.md.
- Tú: review fixtures and test logs; compare original GIRA-51/52 evidence with the new shallow/first-parent policy tests.
- Nhật: explain policy/versioning, reproduce demo, attach actual output and PR to the 12 Jira tasks.

For each task, record the final commit/PR, config/input, expected and actual results, tests, reviewer and merge evidence before Done. See SPRINT2_POLICIES.md for semantics and limits.
