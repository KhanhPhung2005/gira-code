# GitHub URL scan — 2026-11-11

Start — User requested pasting GitHub URL into VS Code and scanning directly.
Design map — Existing local-only client and bound Sprint 2 service are extended with
an authenticated public-HTTPS import route and isolated per-import child scan services.
Existing scan/result/functions contracts are reused. No ML/schema migration.
Relevant GIRA design and report skills were read. D:/CAPSTONE files are absent on
this machine; available project instructions and Downloads design pack were used.

Progress — Full-history no-checkout download, strict URL allowlist, disabled credential
helpers/redirects/prompts, 90-second timeout, unique repository directory and SQLite.
Per-import service lifespan owns its database lock until parent shutdown.
Client constructs scoped routes from a validated session ID and retains local
workspace identity checks for local scans.
Tests — Backend Sprint2 plus import 23 pass. Import recheck 6 pass after error-message
changes. Extension 34 pass including local and GitHub command selection. TypeScript build pass.
One existing httpx/Starlette deprecation warning.
Manual VS Code UI acceptance remains pending.
Learning — A URL import creates local Git objects for the existing extractor. The
result records a pinned commit. session_id scopes HTTP routes, repository_id scopes
SQLite records, scan_id identifies a run. GitHub credentials are not required for
public repositories. Cancellation stops client waiting; backend work can finish.
Stop — Live GitHub Jinja scan completed at SHA 5ef70112a1ff19c05324ff889dd30405b1002044: 60 Python files, first page 100 functions. Changes delivered to Desktop gira-code and extension compiled. Manual VS Code acceptance pending.
2026-11-12 — Fixed Unicode Authorization crash: invalid headers return TOKEN_INVALID/401; non-ASCII or whitespace server tokens fail early with an actionable startup message. Auth and GitHub regression tests: 17 passed. Restart service with a new ASCII token and replace extension token.

2026-11-12 PR #17 conflict resolution
Start - Merge develop into feature/duong-github-url-scan in an isolated clone.
Progress - Preserve GitHub sessions and develop dashboard, v3 features/v4 reports,
snapshot source and optional pilot model. Scope dashboard source/pilot requests to
the imported session and inherit the explicitly configured model in child services.
Validation - Extension build and dashboard build passed; 44 extension tests passed. Backend full run: 135 passed, 1 skipped, one stale schema test reference; corrected reference to ResultManifest-v4, then all 16 affected alignment/import tests passed. Manual VS Code UI acceptance pending. Stop - Conflict resolution prepared locally; remote push awaits user action.
