---
name: gira-design
description: Read and reconcile the complete GIRA analysis, architecture, contracts, data model, QA and BE/FE roadmaps before substantial project implementation or a whole-sprint run.
---

# Read GIRA design before code

For a whole stage, read all numbered Markdown chapters `00_` through `26_` in `D:\CAPSTONE\GIRA_Tai_lieu_2026-10-12_da_sua`, plus that pack's `README.md`, `D:\CAPSTONE\GIRA_IMPLEMENTATION_PLAN.md`, `GIRA_CHECKLIST.md` and latest `GIRA_WORKLOG.md`. Read in manageable batches; do not treat the pack's proposed status as implementation evidence. For a narrow fix, read the index and all chapters relevant to that behavior, its contracts and tests.

Before editing, make a concise design-to-code map: requested PB/CK item; desired behavior; actual implementation and tests; affected API/schema/database/ML assumptions; open ADR or mentor decisions; and verification needed. Resolve the user's revised 05/10/2026 six-sprint schedule against older dates in the design pack. Preserve Must/Stretch distinctions and existing local changes.

GIRA's V1 analyzes local Python Git blobs at a pinned commit. Do not execute or modify the repository being analyzed. File ML risk and function review priority are separate outputs. Keep null/missing reasons and schema versions explicit. Treat future labels and unapproved ML target as a gate. Use source files and tests as evidence of actual behavior; a Graphify graph is only an index.

If design sources conflict, record the specific conflict and the currently authoritative user decision in the worklog; implement independent work while the remaining decision is sought. Do not silently invent a new contract or mark an item Done.
