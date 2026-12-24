> Cập nhật 30/10/2026: extension mặc định dùng API v1 của `backend.sprint2_api`. Sau `/result`, extension tải `/functions?limit=100` và các trang `next_cursor` trong extension host. Chạy `python -m backend.sprint2_api --repository <git-root>` với `GIRA_SESSION_TOKEN`. `gira.apiVersion=v2` chỉ dành cho tương thích cũ. Các hướng dẫn prototype phía dưới chỉ áp dụng khi chủ động chạy `backend.api`; client nhận diện prototype qua health.

# GIRA

> Cài đặt, cấu hình và chạy chương trình: xem [readme.txt](readme.txt).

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

Dùng chung `.venv` Python 3.15 của backend (cùng phiên bản với CI), đứng tại thư mục repo này:

```powershell
python -m pip install -r requirements-ml-pilot.txt
python -m backend.ml.train_pilot
```

Lệnh đọc hai workbook Click/Underthesea đã review trong `D:\CAPSTONE\datasets`, chỉ lấy
`APPROVED` + `train_eligible=True` với schema `file-python-s2-v4`, và ghi model cùng
manifest vào `D:\CAPSTONE\outputs\ml_pilot`. Có thể xem đường dẫn tùy chọn bằng
`python -m backend.ml.train_pilot --help`. Đây là mô hình **pilot chưa đánh giá**:
script không tạo temporal split hoặc điểm rủi ro API chính thức; không bật model trong
`/result` cho tới khi data gate, baseline/test và model card được nhóm xác nhận.

Bộ input 90 ngày đã ghi `history_policy` và `label_policy_version` có thể fit riêng,
không ghi đè pilot cũ:

```powershell
python -m backend.ml.train_pilot `
  --input D:\CAPSTONE\datasets\jinja_25_mau_label_review_scoped_clock_v2_90d_pilot.xlsx `
  --input D:\CAPSTONE\datasets\underthesea_189_reviewed_scoped_clock_v2_90d_pilot.xlsx `
  --input D:\CAPSTONE\datasets\click_jun27_label_review_scoped_clock_v2_90d_pilot.xlsx `
  --output D:\CAPSTONE\outputs\ml_pilot\gira_lr_90d_fit_only.joblib
```

Lệnh `--input` lặp lại thay hai input mặc định, kiểm nhãn đã duyệt và không trộn
history/label policy. Artifact này vẫn là `pilot_not_validated`; chỉ dùng để kiểm
quy trình fit và tái lập, không báo hiệu năng hoặc chọn model khi chưa có temporal test.

### Đánh giá pilot theo thời gian (90 ngày)

Phụng đã duyệt phiếu Click 30/06/2023 (5 POSITIVE, 5 OBSERVED_NEGATIVE, 6 UNKNOWN)
và xác nhận target 90 ngày. Chạy hai pha theo thứ tự để chọn model trên Jinja
24/10/2024 trước khi mở test Underthesea 2026:

```powershell
python -m backend.ml.evaluate_temporal select
python -m backend.ml.evaluate_temporal test
```

Pha đầu ghi `D:\CAPSTONE\outputs\ml_pilot\temporal_90d_selection.json`.
Pha sau kiểm hash input train/validation, bỏ 4 bản ghi Underthesea trùng lineage,
và ghi `temporal_90d_test.json` cùng artifact được chọn. Đọc
`D:\CAPSTONE\outputs\ml_pilot\temporal_90d_model_card.md` trước khi diễn giải.
Đây là đánh giá exploratory trên ba repo, chưa cấp quyền dùng điểm trong API/VSIX.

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
`pilot_score` cho từng file và `status=pilot_not_validated`; `/result` không thay đổi. Nếu không truyền `--pilot-model`, route pilot không
được bật. Service kiểm hash artifact với manifest, feature schema/thứ tự và phiên bản
scikit-learn lúc khởi động; không tải model nhận qua request. Chỉ cho điểm khi history
đầy đủ. Điểm pilot chưa được temporal test hoặc calibration, không diễn giải như xác
suất lỗi đã kiểm chứng.

### Chuyển bản train pilot sang máy khác không dùng Git

Chạy `python tools/build_ml_pilot_bundle.py` từ thư mục repo sau khi có hai workbook
đã review trong thư mục `../datasets`. Lệnh tạo `../outputs/gira_ml_pilot_portable.zip`
chứa source train, dữ liệu, thư viện cần cài và hướng dẫn. Giải nén ZIP trên máy khác,
cài Python 3.15 và làm theo `README.md` trong gói. Không cần Git để train từ hai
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

Backend và ML offline dùng Python 3.15 (CI cũng chạy 3.15; `requirements-ml-pilot.txt` ghim phiên bản thư viện ML). Người dùng extension cần Python 3.12 trở lên (`MIN_PYTHON` trong `extension/src/backendLauncher.ts`; các gói đã ghim cần 3.12).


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
