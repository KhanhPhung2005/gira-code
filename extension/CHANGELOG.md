# Changelog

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
