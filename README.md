# GIRA

Git-based code risk analysis for Python repositories.

MVP: Git history -> metrics -> model -> VS Code extension -> report/CSV.

## Chạy thử

```bash
python -m venv .venv && . .venv/bin/activate   # Windows: .\.venv\Scripts\Activate.ps1
pip install pytest pydantic
pytest                                          # chạy toàn bộ test
python backend/scan_history.py <đường-dẫn-repo> [revision]
```

Dự án chuẩn nhắm Python 3.12 (xem tài liệu thiết kế).

