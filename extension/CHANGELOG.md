# Changelog

## 0.5.5 (2026-12-16)
- Fix: on Windows the GIRA service could freeze while it calculated the defect probability (after the bug-fix labels were complete), and GIRA then failed with "The backend stopped while starting". The service no longer leaves a read waiting on the pipe it uses to notice that VS Code closed; it checks the pipe twice a second instead.
- Fix: GIRA no longer starts a second service beside one that has stopped answering. It waits about 15 seconds, then stops its own frozen service and starts a new one. If a service fails to start, the message now shows the real cause.
- Fix: in a very large repository, where `git status` takes more than 3 seconds, GIRA no longer takes its healthy service for a broken one and restarts it.
- Fix: the leaked-secret check no longer takes minutes on files with very long hex or base64 lines. The findings are the same.
- Fix: GIRA waits for a service that is still shutting down instead of failing with a database error, for example right after reloading the window.
- First start on more machines: GIRA now handles Python from the Microsoft Store, a Python that the Windows install manager installs on first use, and a Python that was removed or replaced later; slow machines get 3 minutes instead of 1 for the service to start.
- AI fix suggestions answer in one click more often: when DeepSeek or the GIRA AI service fails for a moment (timeout, network error, HTTP 5xx, empty answer, rate limit), GIRA tries again by itself, up to 3 times within about 100 seconds. A wrong key, no balance or a used-up daily quota is still reported at once. Failed tries do not use up free suggestions. `gira.ai.requestTimeoutMs` now defaults to 120000 (2 minutes) to leave room for the retries.

## 0.5.4 (2026-12-12)
- Fix: on Windows the GIRA service started but never became ready ("The backend did not become ready in time"), so the extension kept restarting it. Every Git command the service ran waited forever on the input pipe the extension uses to stop the service when VS Code closes. Git, Bandit and the history reader no longer inherit that pipe.

## 0.5.3 (2026-12-10)
- AI fix suggestions without your own key: when no DeepSeek key is saved, GIRA can use the free GIRA AI service set in `gira.ai.proxyUrl` (a small server run by the GIRA team that holds the team's DeepSeek key). It allows 20 suggestions per VS Code install per day; the panel shows how many are left, and when they run out GIRA offers to save your own key. The confirmation names the service before anything is sent. With your own key GIRA still calls DeepSeek directly.

## 0.5.2 (2026-12-07)
- The Analysis report opens in a short view for one role: Tech lead / PM (key numbers, code health bar, the 10 files to review first), Developer (files to refactor and what lowers their health, complex functions with Open and AI suggest, security problems to fix) or QA / Tester (files to test first, functions with their minimum number of test cases). "All data" keeps every column; the long explanations moved into "How to read these rankings".
- Export CSV now saves the view you are in, with plain column names and a short header (repository, commit, how to read it): a file list for a tech lead, functions and problems for a developer, files and test cases for QA. "All data" exports the previous full CSV.
- Shorter editor hints: a title and a few bullets, for example "Complex function: 31 (limit 15) · Hard to read and test. Review it and write tests first. · This does not mean it has a bug. · File: changes often and has low code health." The warning, squiggle and hint of a complex function sit on its `def` line only; its body gets a faint tint with a thin left bar so you can see where it ends (turn off with `gira.highlightComplexFunctionBody`). Each hint now appears once in the hover instead of three times.
- The session token is no longer shown on the Setup screen or in Diagnostics: GIRA creates and stores it itself. A "Local connection" warning with an "Enter session token" button appears only when the service refuses the token (a service you started yourself).
- New AI fix suggestions: a "GIRA AI: suggest fixes" CodeLens appears on functions GIRA rates poorly (complexity at or above `gira.complexityWarningThreshold`, or the top 10% most complex). After you confirm, the local service sends that function's source, its complexity, percentile, file Code Health, churn rank and static findings, with a fixed prompt, to DeepSeek (`deepseek-flash`) and shows 3–5 short refactoring suggestions in a panel. Commands: GIRA: AI Fix Suggestions for a Function, Set DeepSeek API Key, Remove DeepSeek API Key. Save the key with GIRA: Set DeepSeek API Key (VS Code SecretStorage); a service you run yourself can fall back to `DEEPSEEK_API_KEY`. Missing key, wrong key, no balance, rate limit, timeout and network errors each get their own message. The suggestions are advisory and never change a GIRA score.
- Fix: the local service now stops when VS Code stops, even after a crash or a forced kill, instead of keeping port 8765 busy. GIRA starts it with `--exit-with-parent`: the service watches a pipe from the extension and exits when that pipe closes.

## 0.5.1 (2026-12-04)
- Fix: opening a folder that is not a Git repository, a repository without commits, or a machine without Git no longer leaves the dashboard at "Backend unreachable" while the service answers 422. GIRA now checks the folder first and says what to do: install Git, open a folder made with `git clone` (a ZIP download has no Git history), or commit once.
- Opening a subfolder of a repository now works: GIRA starts the service for the repository root and scans the whole repository.

## 0.5.0 (2026-12-02)
- New leaked-secret check: every file of the scanned commit is searched for provider API keys (OpenAI, Anthropic, AWS, GitHub, Google, Stripe, Slack, Hugging Face), private keys, database URLs with a password, committed .env files and hard-coded secrets. Only the kind, file, line and length are reported, never the value. Results are listed first in the Security tab and in the Problems panel (source "GIRA secrets"); `pragma: allowlist secret` hides a false positive.
- New security check: after each scan the local service runs Bandit 1.9.4 on the Python files of the scanned commit. A new Security tab lists the warnings with severity, confidence, rule, CWE and a link to the rule; the file table gets a Security column. Medium and high warnings also appear in the editor and the Problems panel (settings gira.security.enabled, gira.security.editorMinSeverity, gira.security.includeTestFiles). The warnings are advisory and are not part of any ranking.
- Fix: updating the extension while VS Code runs no longer fails with EPERM on Windows; the backend now runs from GIRA's storage folder instead of the extension folder.
- The bundled backend installs Bandit and its dependencies (pinned); the first start after updating reinstalls the packages once.

## 0.4.1 (2026-11-30)
- The local service now installs exact, tested package versions (the same as CI), so every user gets the same set. This needs Python 3.12 or newer.
- New English README for the Marketplace listing, with links to the now public source repository and its issue tracker.
- The dashboard header shows a short "GIRA ✓ Connected" status; the backend address moved to its tooltip.
- The extension ID is now gira-c1se74.gira-git-analysis. Setting descriptions and messages no longer use internal project terms.

## 0.4.0 (2026-11-30)
- The extension starts the bundled backend itself for the open Git root (gira.backend.autoStart, on by default): it finds Python 3.10+, creates a private environment on first use, generates the session token and stops the backend when VS Code closes. New command GIRA: Restart Backend and setting gira.pythonPath.
- Marketplace metadata: MIT license, PNG icon, repository and issue links, keywords.

## 0.3.0 (2026-11-29)
- Code Health (`code-health-rules-v1`, score 1–10) and hotspots replace the old risk score. The extension no longer reads or shows `risk_score`.
- Review tiers combine the churn top 20% with the experimental rank_v6 top 20%.
- Code warnings: syntax errors, complex functions, unreachable code and nested tests, with file-level ranking context.
- Every real scan opens the full dashboard; the Revision box follows `gira.revision`.
- Labels tab for confirming bug-fix commits; defect probability v5 shown as a rough estimate (not calibrated in human-label pilot A1).
- CSV export schema `gira-report-csv-v4`.

## 0.2.5 (2026-11-18)
- Snapshot code warnings in the editor.

## 0.2.4 (2026-11-11)
- Connected dashboard on the local backend, editor annotations, CSV export, bug-fix labels client.

## 0.1.0 (2026-10-24)
- First Scan command and report on sample data (stub mode).
