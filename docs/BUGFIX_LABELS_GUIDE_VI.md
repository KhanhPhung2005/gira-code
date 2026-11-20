# Hướng dẫn: xác nhận bug-fix và xác suất lỗi (v5)

## 1. Cập nhật và chạy

```powershell
cd D:\CAPSTONE\gira-code-develop
python -m pytest backend\tests -q                 # kỳ vọng: 175 passed, 3 skipped
npm --prefix frontend run build:extension
cd extension; npm test; cd ..
python tools\build_connected_vsix.py              # rồi cài lại file VSIX vào VS Code
```

Khởi động lại backend theo cách quen dùng. Xác suất v5 **bật mặc định**, vì đã đạt H1–H4 trên holdout v5. Muốn tắt thì thêm `--defect-probability off`.

Backend dùng lại session token đã tạo trong `%LOCALAPPDATA%\GIRA\sprint2\<repository-id>.token` qua các lần khởi động. Sau lần chạy đầu, dùng `GIRA: Set Session Token` trong VS Code một lần. Nếu đặt `GIRA_SESSION_TOKEN` trong terminal, giá trị đó tạm thời ghi đè token lưu trên đĩa; bỏ biến môi trường trước khi khởi động lại để dùng token bền. Không commit hoặc gửi nội dung file token cho người khác.

Khi chọn **GitHub URL**, backend tải lịch sử đầy đủ của repo public (không shallow). Bước tải có giới hạn 600 giây; extension chờ tối đa 610 giây cho request import. Trong lúc một repo đang tải, yêu cầu GitHub URL khác trả `SCAN_BUSY` (409). Nếu hết hạn, backend dừng cây tiến trình Git và trả `GITHUB_IMPORT_FAILED` (422). Với repo đã có bản clone đầy đủ trên máy, quét workspace local sẽ tránh tải lại lịch sử.

## 2. Gắn nhãn (tab 6 "Xác nhận bug-fix")

1. Quét repo như bình thường. Repo phải có remote `origin` trên github.com.
2. Mở tab **6. Xác nhận bug-fix**. Danh sách gồm:
   - mọi commit trong 360 ngày trước snapshot có chữ fix/bug và có sửa file sản phẩm;
   - 20 commit chọn ngẫu nhiên. Nhóm này dùng để ước lượng các bug-fix không ghi chữ "fix".
3. Bấm **Sửa lỗi** hoặc **Không phải** cho từng commit. Lần đầu, VS Code sẽ hỏi đăng nhập GitHub.
   - Backend gọi GitHub để kiểm tra tài khoản có quyền **push / maintain / admin** trên repo. Không có quyền thì bị từ chối (403).
   - Token GitHub không được lưu. Database chỉ lưu login GitHub, mức quyền, và lịch sử mọi lần sửa nhãn trong bảng `bugfix_label_events`.
4. Khi đủ nhãn, bấm **Tính xác suất**. Màn hình hiện:
   - tỷ lệ file của repo sẽ có bug-fix trong 90 ngày tới, kèm khoảng 90%;
   - xác suất từng file, kèm khoảng 90%.

   Các giá trị hiện kèm nhãn **ĐÃ KIỂM ĐỊNH TRÊN HOLDOUT v5**. Nhãn phụ "Chờ tái tạo trên máy nhóm" còn hiện cho tới khi H5 đạt. `risk_score` chính thức vẫn là `null`.

## 3. Trạng thái kiểm định

- v4: trượt H3 (0,070 so với 0,069), nên không bật.
- v5 (tham số fit lại, 13 repo holdout mới): **đạt H1–H4**.
  - ECE 0,018; Brier skill +0,198.
  - Khoảng 90% chứa tỷ lệ thật ở 13/13 repo.
  - Sai số theo repo 0,053 so với 0,095 của hằng số.
  - recall@20% là 0,60.
- **H5 (tái tạo trên máy nhóm):** chạy trong Anaconda Prompt:
  ```
  cd D:\CAPSTONE\outputs\ml_pilot\gira_defect_probability_v5_2026-11-14\repro_v5
  set GIRA_BACKEND_ROOT=D:\CAPSTONE\gira-code-develop
  python reproduce_v5.py D:\CAPSTONE\datasets\external\v5_repos
  ```
  Kết quả cần là `"verdict": "REPRODUCED"` trong `reports\repro_v5.json`.
- Để bật `risk_score` chính thức còn cần pilot với ít nhất 3 repo thật của nhóm (giao thức v4 §6).
- **Cập nhật 19/11/2026 (FR-07):** giao thức pilot và công cụ ở `D:\CAPSTONE\outputs\ml_pilot\gira_risk_score_pilot_2026-11-19\` (đọc `HUONG_DAN_PILOT_RISK_SCORE.md`). Endpoint `defect-probability` nay luôn trả `risk_score` cho từng file:
  - Không có manifest PASS: `risk_score = null`, `risk_score_reason = "PILOT_NOT_PASSED"`.
  - File test, docs, script nằm trong `unscored_files` với lý do `OUT_OF_SCOPE`.
  - Khi chạy backend với `--risk-score-enablement <risk_score_enablement.json>` hợp lệ: `risk_score` = xác suất v5, `official_risk_score_enabled = true`, kèm metadata (model, sha256 tham số, sha256 manifest, số repo pilot). Manifest sai thì backend không khởi động.

## 4. API mới (cần session token như các route khác)

| Method | Route | Ghi chú |
|---|---|---|
| GET | `/api/v1/repository/labeling` | repo GitHub đang dùng, chế độ xác suất |
| POST | `/api/v1/repository/labeling/verify` | header `X-GitHub-Token`; trả login và quyền |
| GET | `/api/v1/scans/{id}/bugfix-candidates` | danh sách commit cần gắn nhãn và nhãn hiện có |
| PUT | `/api/v1/repository/bugfix-labels/{sha}` | body `{"label": "bugfix" \| "not_bugfix" \| null}` + `X-GitHub-Token` |
| GET | `/api/v1/scans/{id}/defect-probability` | 409 `LABELS_INSUFFICIENT` nếu chưa đủ nhãn; 409 `PROBABILITY_DISABLED` nếu backend chạy với `off` |
