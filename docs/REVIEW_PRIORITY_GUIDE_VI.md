# Hướng dẫn: "Ưu tiên review (thử nghiệm)" — top 20% file trong mỗi repo

Cập nhật 13/11/2026 (CK-015/016). Tính năng này thay cho việc bật `risk_score` chính thức. Lý do: bằng chứng từ v2/v3 cho thấy **thứ hạng thì có ích, còn xác suất thì chưa đáng tin**.

## 1. Tính năng làm gì

- Sau mỗi lần quét, backend xếp các file Python sản phẩm trong **cùng repo** theo `z_churn = (log1p(churn) − trung bình repo) / độ lệch chuẩn repo`. Khi churn bằng nhau, file xếp theo tên.
- **20% file đầu** (làm tròn lên) được gắn `priority = "top"`. Dashboard hiển thị cột **Ưu tiên review** với nhãn `#hạng · Top 20%`.
- Thứ tự này đúng bằng thứ tự của model Logistic Regression v3 đã đóng băng (`gira_risk_v3_frozen.joblib`) trong một repo, vì các feature cấp repo như nhau cho mọi file. Do đó backend không cần nạp file pickle hay scikit-learn.
- `risk_score` của file **vẫn là `null`**. API luôn trả `official_risk_score_enabled: false` và `probability_available: false`. Extension từ chối payload nào trái với điều này.

## 2. Vì sao chỉ là thứ hạng

| Lần kiểm | Thứ hạng (recall@20%, ngẫu nhiên = 0,20) | Xác suất |
|---|---|---|
| Holdout v2 (5 repo, 167 file) | 0,583 ✓ | Trượt: ECE 0,20, gắn cờ 43% |
| Holdout v3 (7 repo, 411 file) | 0,333 ✓ | Trượt: Brier kém tham chiếu, sai số theo repo 0,108 |

Chi tiết: `D:\CAPSTONE\outputs\ml_pilot\gira_risk_score_v2_2026-11-13\reports\` và `..._v3_2026-11-13\reports\`.

**Cách nói khi demo hoặc bảo vệ:** "GIRA gợi ý 20% file nên review trước. Trên dữ liệu kiểm chứng chưa từng dùng để huấn luyện, nhóm file này chứa 33–58% số file có commit sửa lỗi trong 90 ngày sau, so với 20% nếu chọn ngẫu nhiên. GIRA không đưa ra xác suất lỗi, vì bài kiểm hiệu chỉnh xác suất chưa đạt."

## 3. API

`GET /api/v1/scans/{scan_id}/review-priority` (cùng Bearer token; route này cũng có dưới `/github/{session}/…`).

```json
{"scan_id": "...", "status": "experimental_ranking", "policy": "within_repo_top20_log_churn_v3",
 "budget": 0.2, "total": 41, "flagged": 9, "official_risk_score_enabled": false,
 "probability_available": false,
 "files": [{"path": "src/a.py", "churn": 1520.0, "z_churn": 1.84, "rank": 1, "priority": "top", "percentile": 0.024}]}
```

| Mã lỗi | Ý nghĩa |
|---|---|
| 404 `SCAN_NOT_FOUND` | Scan không tồn tại |
| 409 `RESULT_NOT_READY` | Scan chưa hoàn tất |
| 409 `RESCAN_REQUIRED` | Scan được tạo bằng extractor cũ, cần quét lại |
| 409 `HISTORY_INCOMPLETE` | Repo là shallow clone. Chạy `git fetch --unshallow` rồi quét lại |

Route này không cần `--pilot-model` và luôn được bật.

## 4. Chạy và kiểm tra trên Windows

```powershell
cd D:\CAPSTONE\gira-code-develop
.\.venv\Scripts\Activate.ps1

# 1) Test backend (đã chạy trong môi trường tách riêng: 165 pass, 3 skip)
python -m pytest -q
python -m pytest -q backend/tests/test_review_priority.py

# 2) Test extension (đã chạy trên máy này: 49/49 pass)
cd extension
npm test
cd ..

# 3) Build dashboard và đóng gói VSIX (bước này phải chạy trên Windows)
cd frontend
npm run build:extension
cd ..
python tools\build_connected_vsix.py      # -> D:\CAPSTONE\outputs\gira-0.2.4-inspector.vsix

# 4) Chạy backend để demo
$env:GIRA_SESSION_TOKEN = "<token-local>"
python -m backend.sprint2_api --repository <git-root-can-quet>
```

Trong VS Code:
1. Cài lại file `.vsix` (Extensions → … → Install from VSIX).
2. Chạy **GIRA: Set Session Token**, rồi **GIRA: Mở Bảng Điều Khiển** → **Scan**.
3. Tab **Analysis Report** sẽ có badge "Ưu tiên review (thử nghiệm): N file top 20%", và cột **Ưu tiên review** trong bảng file.

Kiểm tra nhanh bằng API: `curl -H "Authorization: Bearer <token>" http://127.0.0.1:8765/api/v1/scans/<scan_id>/review-priority`

## 5. Giới hạn

- Thứ hạng gần như bằng thứ hạng churn. Giá trị thêm vào là **bằng chứng đã kiểm chứng** và một **ngân sách review cố định**, không phải một model phức tạp hơn.
- Bằng chứng chỉ đến từ thư viện Python mã nguồn mở có ghi news fragment. Repo sinh viên có thể khác.
- Muốn có xác suất thật thì cần nhãn bug-fix của chính repo được quét, ví dụ để người dùng xác nhận commit sửa lỗi trong GIRA. Hướng này cần thiết kế thêm.

## 6. File đã thay đổi

| File | Thay đổi |
|---|---|
| `backend/review_priority.py` | Mới: hàm thuần, tất định |
| `backend/scoring_routes.py` | Thêm route `/review-priority` |
| `backend/tests/test_review_priority.py` | Mới: 12 test, gồm cả test chạy API thật |
| `extension/src/client.ts` | `fetchReviewPriority()` kèm kiểm tra payload chặt |
| `extension/src/extension.ts` | Gọi API sau khi quét xong, truyền `review_priority` sang dashboard |
| `extension/test/review-priority.test.cjs` | Mới: 5 test |
| `frontend/src/ConnectedApp.tsx` | Badge, cột **Ưu tiên review**, sắp xếp theo hạng |

Các file khác trong nhánh không bị đụng tới. Chưa có commit Git nào được tạo.

## 5. Lý do, cảnh báo và ưu tiên hàm (G04, cập nhật 14/11/2026)

- Mỗi file trong `/review-priority` có thêm `evidence` (vị trí của file trong scan theo `churn`, `touching_commits`, `contributor_count`, `recency_days`: giá trị và `share_exceeded` = tỷ lệ file khác mà file này vượt) và `warnings`:
  - `CHURN_MISSING_RANKED_AT_MEAN`: thiếu churn (ví dụ shallow clone), file bị đặt ở mức trung bình repo nên thứ hạng kém tin cậy.
  - `CHURN_NOT_DISCRIMINATIVE`: mọi file có churn bằng nhau, thứ hạng chỉ theo tên file.
  - `TIME_FEATURES_MISSING`: thiếu tuổi file/lần sửa gần nhất (ví dụ commit lệch giờ).
  Đây là dữ kiện để người review đọc, **không phải nguyên nhân gây lỗi**. Dashboard hiển thị ở cột "Lý do / cảnh báo".
- **Ưu tiên hàm tách riêng khỏi thứ hạng file.** Quy tắc `function-complexity-percentile-v1`: `priority_percentile` = tỷ lệ hàm trong scan có độ phức tạp ≤ hàm này; ≥ 0,9 là top 10%. Không có nhãn lỗi theo hàm nên đây không phải dự đoán ML.
- **Chú thích trong editor (G05/PB16):** khi mở file Python của lần quét local, cuối dòng 1 hiện thứ hạng file, cuối dòng `def` hiện độ phức tạp; rê chuột để xem giải thích. Chú thích chỉ hiện khi byte của file trên đĩa trùng blob Git đã quét (chấp nhận CRLF của Windows); file đã sửa hoặc chưa lưu sẽ ẩn chú thích và báo cần quét lại. Tắt/bật: lệnh `GIRA: Bật/tắt chú thích trong editor` hoặc setting `gira.annotations.enabled`.
