> Cập nhật 30/10/2026: extension mặc định dùng API v1 của `backend.sprint2_api`. Sau `/result`, extension tải `/functions?limit=100` và các trang `next_cursor` trong extension host. Chạy `python -m backend.sprint2_api --repository <git-root>` với `GIRA_SESSION_TOKEN`. `gira.apiVersion=v2` chỉ dành cho tương thích cũ. Các hướng dẫn prototype phía dưới chỉ áp dụng khi chủ động chạy `backend.api`; client nhận diện prototype qua health.

# GIRA

Git-based code risk analysis for Python repositories.

## Sprint 2 — phần Backend/Git của Nhật

Đã có extractor Git/Python, schema dùng chung, API v1 phân trang function và SQLite (v2 giữ tương thích). Hướng dẫn đầy đủ:
[chạy, demo, nghiệm thu và đưa vào develop](docs/SPRINT2_NHAT_GUIDE_VI.md).
Xem [policy/định nghĩa metrics](docs/SPRINT2_POLICIES.md) và
[bằng chứng kiểm thử](docs/SPRINT2_EVIDENCE.md).

Chạy service mới bằng `python -m backend.sprint2_api --repository <git-root>`
sau khi đặt `GIRA_SESSION_TOKEN`. Extension mặc định `gira.apiVersion = v1`.
`backend.api` và hướng dẫn prototype bên dưới vẫn dành cho v1; chọn `gira.apiVersion = v1`
nếu muốn dùng prototype cũ. Sprint 2 chưa huấn luyện model hoặc tạo điểm ML.

MVP: Git history -> metrics -> model -> VS Code extension -> report/CSV.

## Train thử ML từ source (CK-016 pilot)

Trong môi trường Anaconda `gira-ml` dùng Python 3.12, đứng tại thư mục repo này:

```powershell
python -m pip install -r requirements-ml-pilot.txt
python -m backend.ml.train_pilot
```

Lệnh đọc hai workbook Click/Underthesea đã review trong `D:\CAPSTONE\datasets`, chỉ lấy
`APPROVED` + `train_eligible=True` với schema `file-python-s2-v3`, và ghi model cùng
manifest vào `D:\CAPSTONE\outputs\ml_pilot`. Có thể xem đường dẫn tùy chọn bằng
`python -m backend.ml.train_pilot --help`. Đây là mô hình **pilot chưa đánh giá**:
script không tạo temporal split hoặc điểm rủi ro API chính thức; không bật model trong
`/result` cho tới khi data gate, baseline/test và model card được nhóm xác nhận.

### Nối thử model vào Backend (CK-017 pilot)

Chỉ dùng artifact local tin cậy đã train ở trên. Trong Anaconda Prompt:

```bat
conda activate gira-ml
cd /d D:\CAPSTONE\gira-code-develop
set GIRA_SESSION_TOKEN=<session-token-local>
python -m backend.sprint2_api --repository <git-root-can-quet> --pilot-model D:\CAPSTONE\outputs\ml_pilot\gira_lr_pilot.joblib
```

Sau khi quét bằng extension hoặc API, gọi
`GET /api/v1/scans/{scan_id}/pilot-scores` với cùng Bearer token. Endpoint riêng trả
`pilot_score` cho từng file và `status=pilot_not_validated`; `/result` và trường
`risk_score` tiếp tục giữ nguyên. Nếu không truyền `--pilot-model`, route pilot không
được bật. Service kiểm hash artifact với manifest, feature schema/thứ tự và phiên bản
scikit-learn lúc khởi động; không tải model nhận qua request. Chỉ cho điểm khi history
đầy đủ. Điểm pilot chưa được temporal test hoặc calibration, không diễn giải như xác
suất lỗi đã kiểm chứng.

### Chuyển bản train pilot sang máy khác không dùng Git

Chạy `python tools/build_ml_pilot_bundle.py` từ thư mục repo sau khi có hai workbook
đã review trong thư mục `../datasets`. Lệnh tạo `../outputs/gira_ml_pilot_portable.zip`
chứa source train, dữ liệu, thư viện cần cài và hướng dẫn. Giải nén ZIP trên máy khác,
cài Python 3.12 và làm theo `README.md` trong gói. Không cần Git để train từ hai
workbook đã chuẩn bị; muốn **trích xuất lại feature từ repository** vẫn cần Git và
repository nguồn. Nếu đã có gói cùng tên, dùng `--destination` với đường dẫn mới để
không ghi đè dữ liệu cũ. Chỉ chia sẻ workbook trong phạm vi nhóm được phép sử dụng.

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

## VS Code extension — Sprint 2 tasks 2.20–2.21

TypeScript extension and `GIRA: Scan` with local FastAPI integration are in
[`extension/`](extension/README.md). Open this repository root in VS Code,
run `npm --prefix extension ci`, then press F5 with
**Run GIRA Extension (Sprint 2 Service)**. In the Extension Development Host,
open a folder and run **GIRA: Scan** from the Command Palette.

Start the Python service for the same Git root and set the session token as described in
[`extension/README.md`](extension/README.md). The default mode is now `service`;
Sprint 1 sample responses remain available with `gira.mode = stub`.
Build/check: `npm --prefix extension test`.
