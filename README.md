# GIRA

Git-based code risk analysis for Python repositories.

MVP: Git history -> metrics -> model -> VS Code extension -> report/CSV.

## Chạy thử

```bash
python -m venv .venv && . .venv/bin/activate   # Windows: .\.venv\Scripts\Activate.ps1
pip install -r requirements-api-test.lock.txt
pytest                                          # chạy toàn bộ test
python backend/scan_history.py <đường-dẫn-repo> [revision]
```

Dự án chuẩn nhắm Python 3.12 (xem tài liệu thiết kế).


Sprint 1 loopback prototype: [API contract and FE fixtures](docs/API_CONTRACT_EXAMPLES.md).
Test evidence and limitations: [Sprint 1 backend evidence](docs/SPRINT1_BACKEND_EVIDENCE.md).

## VS Code extension — Sprint 1 tasks 1.17–1.18

TypeScript skeleton and `GIRA: Scan` with local sample responses are in
[`extension/`](extension/README.md). Open this repository root in VS Code,
run `npm --prefix extension ci`, then press F5 with
**Run GIRA Extension (Sprint 1 Stub)**. In the Extension Development Host,
open a folder and run **GIRA: Scan** from the Command Palette.

This demo uses backend JSON fixtures; it does not scan the workspace or call the Python API.
Build/check: `npm --prefix extension test`.
