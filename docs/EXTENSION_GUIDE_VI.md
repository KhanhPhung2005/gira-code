# Hướng dẫn extension GIRA 0.4.1 (tiếng Việt, cho nhóm phát triển)

> Cập nhật 30/11/2026. Bản README tiếng Anh trong `extension/README.md` là trang giới thiệu trên Marketplace; file này giữ hướng dẫn chi tiết cho nhóm. GIRA giúp chọn **file Python nào nên review trước** dựa trên lịch sử Git tại một commit được ghim. Extension là giao diện VS Code; mọi phân tích chạy trong backend cục bộ (`backend.sprint2_api`), source code không rời khỏi máy.

## 1. Chạy

**Cần có:** Python 3.12 trở lên (các thư viện ghim trong `extension/backend-requirements.txt` cần 3.12) và Git trên máy.

**Backend tự khởi động** (mặc định, `gira.backend.autoStart = true`): mở **Git root** cần quét, bấm biểu tượng GIRA. Extension tự:
1. tìm Python (`py -3`, `python`, `python3`, hoặc `gira.pythonPath`);
2. lần đầu tạo môi trường riêng trong thư mục lưu trữ của extension và cài đúng phiên bản đã ghim của `fastapi`, `pydantic`, `uvicorn`, `numpy` (cần mạng, khoảng 20–60 giây);
3. chạy backend đi kèm VSIX cho đúng thư mục đó ở `127.0.0.1:8765`, tạo token ngẫu nhiên, lưu vào SecretStorage. Không cần **Set Session Token**;
4. tắt backend khi đóng VS Code. Log ở Output → **GIRA Backend**; khởi động lại bằng **GIRA: Restart Backend**.

Nếu đã có backend bạn tự chạy cho đúng repo đó (và token đã lưu khớp), extension dùng luôn backend ấy. Nếu cổng 8765 đang phục vụ repo khác, extension báo lỗi chứ không tắt chương trình đó.

**Tự chạy backend** (đặt `gira.backend.autoStart = false`), terminal tại thư mục gốc repo GIRA:
```powershell
.\.venv\Scripts\python.exe -m backend.sprint2_api --repository <Git-root-cần-quét>
```
Token phiên lấy từ biến môi trường `GIRA_SESSION_TOKEN`; nếu không có, backend tạo file `.token` riêng cho repo đó trong `%LOCALAPPDATA%\GIRA\sprint2\`. Sau đó chạy **GIRA: Set Session Token**.

**Extension:**
```powershell
python tools/build_connected_vsix.py          # build dashboard + extension, ghi ../outputs/gira-0.4.1-code-warnings.vsix
code --install-extension ..\outputs\gira-0.4.1-code-warnings.vsix --force
```
Sau khi cài: **Developer: Reload Window**, mở **Git root** cần quét, bấm biểu tượng GIRA ở Activity Bar. Backend tự khởi động (mục trên).

## 2. Quét
- **GIRA: Scan** (hoặc nút Scan ở tab Setup), chọn **Local workspace** hoặc **GitHub URL** (repo public, ví dụ `https://github.com/pallets/jinja`).
- Revision lấy từ `gira.revision` (mặc định `HEAD`); ô Revision trên dashboard theo setting này. Chỉ commit được ghim được phân tích; thay đổi chưa commit bị bỏ qua và có cảnh báo.
- Mọi lần scan thật đều mở **dashboard** đầy đủ. Báo cáo HTML đơn giản chỉ còn cho chế độ demo (`gira.mode = stub`).

## 3. Dashboard
| Tab | Nội dung |
|---|---|
| Setup & Scan | Branch, SHA, cấu hình, trạng thái backend: *Defect probability v5* và *ML ranking rank_v6* |
| Scan Progress | Tiến độ thật từ backend |
| Analysis result | Badge (Review priority, ML ranking, Code health, Review tiers), bảng file, **Order by**, bảng hàm, xuất CSV, nút Code warnings |
| Inspection | Source tại đúng commit đã quét, lý do xếp hạng, Code Health của file |
| Diagnostics | Schema, lịch sử, cảnh báo của báo cáo |
| Labels | Gắn nhãn commit sửa lỗi và xem xác suất v5 |

**Order by:**
- *Churn (official)*: thứ tự chính thức, top 20% churn trong repo (đánh giá trên holdout v6/v7).
- *ML rank_v6 (experimental)*: không vượt churn trên holdout v6/v7, chỉ để tham khảo, có cột yếu tố chính.
- *Review tiers*: Tier 1 = cả churn và ML cùng đánh dấu, Tier 2 = một bên, Tier 3 = không bên nào.
- *Hotspots*: file trong top 20% churn có Code Health dưới 8 lên trước.

**Muốn bắt nhiều lỗi hơn: review 40–50% danh sách.** GIRA xếp hạng **mọi** file; nhãn "Top 20%" chỉ đánh dấu phần đầu. Đi tiếp xuống danh sách thì bắt được nhiều file lỗi hơn:

| Review (theo thứ tự churn) | Bắt được khoảng | Nguồn |
|---:|---:|---|
| 20% (mặc định) | 50–59% | holdout v6/v7, đã kiểm định |
| 30% | ~66% | thăm dò 97 repo |
| 40% | ~76% | thăm dò 97 repo |
| 50% | ~83% | thăm dò 97 repo |

Cách làm:
1. Chọn **Order by: Churn (official)**.
2. Số file cần xem = tổng số file × 0,4 (hoặc 0,5), làm tròn lên. Ví dụ repo 53 file: 22 file (40%) hoặc 27 file (50%).
3. Review từ hạng #1 tới hạng đó. Hoặc **GIRA: Export CSV Report**, mở bằng Excel, lọc dòng `record_type = file` có `review_rank` ≤ số file vừa tính.

Mức 30–50% là kết quả **thăm dò** (leave-repo-out trên 97 repo, xem [docs/ML_DO_CHINH_XAC_HOLDOUT_V6_V7.md](ML_DO_CHINH_XAC_HOLDOUT_V6_V7.md) mục 5); chỉ mức 20% đã được kiểm định trên holdout.

## 4. Code Health và hotspot
Điểm 1–10 theo quy tắc `code-health-rules-v1`: trừ điểm cho hàm phức tạp (độ phức tạp cyclomatic McCabe ≥ 10), hàm dài, lồng sâu, nhiều tham số, file lớn, nhiều hàm phức tạp. **Đây là quy tắc, không phải xác suất lỗi.** Chi tiết: [docs/CODE_HEALTH_GUIDE_VI.md](CODE_HEALTH_GUIDE_VI.md).

## 5. Code warnings
**Code warnings (VS Code)** hoặc **GIRA: Show Code Warnings**: lỗi cú pháp (đỏ), hàm phức tạp (ngưỡng `gira.complexityWarningThreshold`, mặc định 15), code không chạy tới, test lồng nhau (vàng). Mỗi cảnh báo kèm dòng ngữ cảnh cấp file (tầng, hạng churn/ML, Code Health). Cảnh báo gắn với snapshot đã quét và tự ẩn khi nội dung file đã khác. Xem [docs/CODE_WARNINGS_GUIDE.md](CODE_WARNINGS_GUIDE.md).

## 6. Nhãn và xác suất v5
Tab Labels liệt kê commit cần xác nhận (commit có từ khóa sửa lỗi kiểu SZZ và một mẫu ngẫu nhiên). Chỉ tài khoản GitHub có quyền push/maintain/admin mới gắn nhãn được. Sau khi gắn đủ, xác suất v5 cho từng file kèm khoảng 90%. Thẻ có badge **NOT CALIBRATED IN HUMAN-LABEL PILOT A1**: hãy coi con số là ước lượng thô.

## 7. CSV
Schema `gira-report-csv-v4` (RFC 4180, UTF-8 BOM, chặn công thức Excel): dòng file, hàm, cảnh báo; có review rank, ML rank, review tier, code health, level, hotspot và policy của từng giá trị.

## 8. Cấu hình chính
| Setting | Mặc định | Tác dụng |
|---|---|---|
| `gira.backend.autoStart` | `true` | Tự khởi động backend đi kèm cho Git root đang mở |
| `gira.pythonPath` | (trống) | Python dùng để tạo môi trường backend; trống = tự tìm |
| `gira.serviceUrl` | `http://127.0.0.1:8765` | Địa chỉ backend (chỉ loopback); backend tự khởi động dùng cổng này |
| `gira.revision` | `HEAD` | Commit/ref cần quét |
| `gira.complexityWarningThreshold` | `15` | Ngưỡng cảnh báo hàm phức tạp |
| `gira.annotations.enabled` | `true` | Chú thích trong editor |
| `gira.requestTimeoutMs` / `gira.scanTimeoutMs` | `10000` / `120000` | Thời gian chờ |
| `gira.mode` | `service` | `stub` = dữ liệu demo |

## 9. Giới hạn
- Chỉ Python; chỉ repo local hoặc GitHub public.
- Cancel chỉ dừng chờ ở extension; tác vụ backend có thể tiếp tục tới hết thời hạn.
- Backend tự khởi động dùng một cổng (8765): hai cửa sổ VS Code mở hai repo khác nhau cùng lúc thì cửa sổ thứ hai báo cổng đang bận.
- Scan GitHub tải toàn bộ lịch sử (tối đa 600 giây), mỗi lần một repo. Bản tải của các backend đã dừng được tự dọn khi backend khởi động hoặc khi nhập URL mới.
- Chú thích trong editor không áp dụng cho scan GitHub (repo không nằm trong workspace).

## 10. Kiểm thử
```powershell
npm --prefix extension test
.\.venv\Scripts\python.exe -m pytest backend/tests -q
```
GitHub Actions (`.github/workflows/ci.yml`) chạy backend pytest, kiểm tra kiểu và build dashboard, test extension và build VSIX cho mọi PR và push vào `main`/`develop`. Nghiệm thu thủ công: [docs/MANUAL_ACCEPTANCE_GUIDE_VI.md](MANUAL_ACCEPTANCE_GUIDE_VI.md).
