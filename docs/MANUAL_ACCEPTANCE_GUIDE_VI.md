# Hướng dẫn kiểm thử thủ công GIRA 0.3.0 (Manual Acceptance)

> **Cập nhật 29/11/2026:** `risk_score` đã bị gỡ khỏi dự án. Backend không còn `risk_scoring.py`, `research_labeling.py`, cờ `--risk-score-enablement` hay `--research-labeling`. API không còn trường `risk_score`/`official_risk_score_enabled`. FR-07 nay là Code Health và hotspot. Các đoạn nói về risk_score bên dưới chỉ còn giá trị lịch sử.


Mục tiêu: chứng minh trên **máy nhóm (Windows)** rằng mọi chức năng ghi "Implemented" trong Proposal v1.2 chạy đúng. Mỗi test case cần có **ảnh chụp màn hình** và **kết quả Pass/Fail**, ghi vào file Test Case.

- Thời gian dự kiến: khoảng 2–3 giờ.
- Người thực hiện: ____________
- Ngày: ____________

---

## Phần 0. Chuẩn bị (làm một lần)

### 0.1 Tạo thư mục chứa bằng chứng
```powershell
mkdir D:\CAPSTONE\acceptance_2026-11
```
Đặt tên ảnh theo mã test case, ví dụ `TC_ACC_03_ranking.png`. Chụp bằng `Win + Shift + S`, rồi lưu vào thư mục này.

### 0.2 Kiểm tra tự động trước (bắt buộc pass)
Mở PowerShell:
```powershell
cd D:\CAPSTONE\gira-code-develop
git log --oneline -1
.venv\Scripts\python -m pytest backend\tests -q
cd extension; npm test; cd ..
```
- [ ] Ghi lại **mã commit** đang test: `________`. Mọi bằng chứng gắn với commit này.
- [ ] pytest: khoảng `267 passed, 2 skipped`, không có `failed`.
- [ ] npm test: `# pass 91`, `# fail 0`.
- 📸 Chụp `TC_ACC_00_tests.png`, gồm cả 3 lệnh và kết quả.

### 0.3 Cài extension
```powershell
code --install-extension D:\CAPSTONE\outputs\gira-0.3.0-code-warnings.vsix --force
```
Mở VS Code, bấm `Ctrl+Shift+P`, chọn **Developer: Reload Window**.

### 0.4 Chọn repo để test
| Dùng cho | Repo | Lý do |
|---|---|---|
| Scan local, gắn nhãn | `D:\CAPSTONE\gira-code-develop` | Có remote GitHub, bạn có quyền push |
| Scan GitHub URL | `https://github.com/pallets/itsdangerous` | Repo public, nhỏ, tải nhanh |

### 0.5 Khởi động backend
Mở **một terminal riêng và để nguyên** trong suốt quá trình test:
```powershell
cd D:\CAPSTONE\gira-code-develop
.venv\Scripts\python -m backend.sprint2_api --repository D:\CAPSTONE\gira-code-develop
```
Chờ đến khi thấy dòng `Uvicorn running on http://127.0.0.1:8765`. **Không bấm Ctrl+C** trong lúc import, vì việc này mất khoảng 10–30 giây.

> Nếu báo `WinError 10048`, tức cổng 8765 đang bận, thì đang có backend cũ chạy. Tìm terminal cũ và tắt nó, hoặc khởi động lại máy.

---

## Phần 1. Các test case

Mỗi test case gồm: **Bước làm**, **Kết quả mong đợi**, **Ảnh cần chụp**. Sau mỗi case, ghi vào bảng tổng hợp ở Phần 2.

### TC_ACC_01: Kết nối backend và session token (FR-11, NFR-08)
**Bước làm**
1. Trong VS Code, mở thư mục `D:\CAPSTONE\gira-code-develop`.
2. Bấm `Ctrl+Shift+P`, chọn **GIRA: Set Session Token**. Dán token được backend tạo trong file `%LOCALAPPDATA%\GIRA\sprint2\<repository-id>.token`. Mở file này bằng Notepad, **không gửi nội dung cho ai**.
3. Mở sidebar GIRA, chọn **1. Setup & Scan**.

**Mong đợi**
- Trạng thái kết nối hiện **Connected** hoặc **READY**, kèm Branch HEAD và HEAD SHA.
- Hai dòng trạng thái:
  - **Defect probability v5: ON**
  - **ML ranking rank_v6: EXPERIMENTAL · toggle in report**
- **Không** có dòng nào về Risk score (đã ẩn, xem TC_ACC_16).
- Sidebar mục ML hiện **Rankings ready: scan to view** khi chưa scan, và **Churn (official) + ML rank_v6 (experimental)** sau khi scan.

📸 `TC_ACC_01_setup.png`. **Che token** nếu nó lộ trên ảnh.

### TC_ACC_02: Scan repo local (FR-01 → FR-04)
**Bước làm**
1. Bấm **Scan repository** ở tab 1, hoặc chạy lệnh **GIRA: Scan** rồi chọn nguồn local.
2. Theo dõi tab **2. Scan Progress**.

**Mong đợi**
- Thanh tiến trình chạy đến khi xong, báo **Scan result received**, rồi tự chuyển sang tab 3.
- Tab 3 hiện số file Python và số hàm, gắn nhãn **REAL GIT** (không phải SAMPLE DATA).
- Có mã commit đầy đủ của lần scan.
- Ghi lại: số file `___`, số hàm `___`, thời gian scan khoảng `___` giây.

📸 `TC_ACC_02a_progress.png`, `TC_ACC_02b_result.png`.

### TC_ACC_03: Xếp hạng ưu tiên file theo churn (FR-08, FR-09, FR-17)
**Bước làm**
1. Ở tab **3. Analysis Report**, xem bảng **File review priority**. Chế độ mặc định phải là **Churn (official)**.
2. Chọn một file trong top và đọc cột **Reasons / warnings**.

**Mong đợi**
- Khoảng 20% file đầu danh sách được đánh dấu ưu tiên.
- Mỗi file có lý do, ví dụ phần trăm file mà churn, số commit, số người sửa của file đó vượt qua.
- Không có chỗ nào ghi "bug" hay "lỗi chắc chắn". Đây là xếp hạng, không phải chẩn đoán.
- Kiểm tra tay một file: số Churn = Added + Deleted.

📸 `TC_ACC_03_ranking.png`.

### TC_ACC_04: Chuyển sang ML rank_v6 (thử nghiệm)
**Bước làm**
1. Ở tab 3, tại dòng **Order by**, bấm **ML rank_v6 (experimental)**.
2. Xem cột **ML rank (exp.)** và **ML: main factors**.
3. Bấm lại **Churn (official)**.

**Mong đợi**
- Mọi file sản phẩm đều có hạng ML. File test, docs, scripts có thể bị loại và có ghi lý do.
- Có đoạn chú thích rõ đây là **experimental** và churn vẫn là thứ tự chính thức.
- Cột "main factors" ghi feature chính, ví dụ executable_loc, commits_365d hoặc churn.
- Bấm lại Churn thì thứ tự trở về như TC_ACC_03.

📸 `TC_ACC_04a_ml.png`, `TC_ACC_04b_back_churn.png`.

### TC_ACC_05: Hàm phức tạp (FR-14, FR-15)
**Bước làm**
1. Mở tab **4. Code & Inspection** và chọn một file trong top.
2. Xem danh sách **Functions in this file**.

**Mong đợi**
- Mỗi hàm có tên, khoảng dòng, độ phức tạp và percentile.
- Top 10% hàm phức tạp nhất được tô nổi bật.
- Có ghi chú rằng đây là luật **function-complexity-percentile-v1**, không phải xác suất lỗi.
- Kiểm tra tay một hàm nhỏ: đếm số if, for, while, except rồi cộng 1. Kết quả phải bằng cột Complexity.

📸 `TC_ACC_05_functions.png`.

### TC_ACC_06: Chú thích trong editor (FR-16)
**Bước làm**
1. Mở một file `.py` trong top bằng VS Code.
2. Rê chuột lên tên hàm hoặc dòng có chú thích (CodeLens hoặc decoration).
3. Chạy **GIRA: Toggle Editor Annotations** hai lần.

**Mong đợi**
- Hover hiện hạng của file và độ phức tạp của hàm, kèm câu "not a defect probability".
- Toggle lần 1 thì chú thích biến mất, toggle lần 2 thì hiện lại. Mỗi lần có thông báo.

📸 `TC_ACC_06_hover.png`.

### TC_ACC_07: Chú thích tự ẩn khi code khác bản đã scan (FR-16, NFR-06)
**Bước làm**
1. Trong file của TC_ACC_06, gõ thêm một dòng trống, **không lưu**, rồi xem chú thích.
2. Bấm `Ctrl+Z` để hoàn tác.

**Mong đợi**
- Khi nội dung khác bản đã scan, chú thích và cảnh báo của file đó **ẩn đi**.
- Hoàn tác về đúng nội dung cũ thì chúng hiện lại.

📸 `TC_ACC_07_hidden.png`.

> ⚠️ Không lưu file. Nếu lỡ lưu, chạy `git checkout -- <file>` để trả lại.

### TC_ACC_08: Cảnh báo code (FR-20)
**Bước làm**
1. Mở tab **5. Diagnostics & Warnings**, hoặc bấm nút **Code warnings (VS Code)**.
2. Mở **Problems panel** (`Ctrl+Shift+M`).

**Mong đợi**
- Hàm có độ phức tạp ≥ 15 hiện cảnh báo **GIRA_COMPLEX_FUNCTION**.
- Bấm vào cảnh báo thì nhảy đến đúng dòng.
- Nếu repo không có hàm nào ≥ 15, ghi "Không có hàm vượt ngưỡng" và kiểm tra lại bằng TC_ACC_09.

📸 `TC_ACC_08_problems.png`.

### TC_ACC_09: Xuất CSV (FR-17)
**Bước làm**
1. Bấm **Export CSV** ở tab 3, hoặc chạy lệnh **GIRA: Export CSV Report**.
2. Lưu file vào `D:\CAPSTONE\acceptance_2026-11\gira_report.csv`, rồi mở bằng Excel.

**Mong đợi**
- File có cột `ml_rank`, `ml_top20`, `ml_score`, `ml_ranking_model`, `review_tier`, `code_health`, `hotspot`. **Không** có cột `risk_score`.
- Số dòng bằng số file trong report.
- `risk_score` đã bị ẩn khỏi CSV vì pilot A1 FAIL. Đây là kết quả **đúng**.
- Không có token hay email trong file.

📸 `TC_ACC_09_csv_excel.png`. Lưu luôn file CSV vào thư mục bằng chứng.

### TC_ACC_10: Scan bằng GitHub URL (FR-18)
**Bước làm**
1. Chạy **GIRA: Scan** và chọn **GitHub URL**.
2. Nhập `https://github.com/pallets/itsdangerous`.
3. Thử thêm một URL sai, ví dụ `github.com/abc`.

**Mong đợi**
- URL đúng: tải về rồi scan. Report hiện số file, số hàm và xếp hạng.
- URL sai: báo ngay *"Enter a URL like https://github.com/owner/repo."*, không gửi yêu cầu đi.
- Chú thích trong editor **không** hiện cho repo GitHub, vì không có file local tương ứng.

📸 `TC_ACC_10a_github.png`, `TC_ACC_10b_invalid_url.png`.

> Scan lại repo local (TC_ACC_02) trước khi sang TC_ACC_11.

### TC_ACC_11: Danh sách commit cần xác nhận (FR-19)
**Bước làm**
1. Mở tab **6. Confirm bug fixes**.

**Mong đợi**
- Danh sách gồm hai nhóm: commit **Mentions fix/bug** và commit **Random sample** (tối đa 20).
- Mỗi commit có mã, tiêu đề, ngày và các file sản phẩm bị sửa.
- Có dòng ghi chú rằng chỉ tài khoản GitHub có quyền push, maintain hoặc admin mới được gắn nhãn.
- Ghi lại: số commit keyword `___`, số commit random `___`.

📸 `TC_ACC_11_candidates.png`.

### TC_ACC_12: Gắn nhãn và kiểm tra quyền (FR-19, NFR-07)
**Bước làm**
1. Bấm **Bug fix** hoặc **Not a fix** cho commit đầu tiên.
2. Lần đầu bấm, VS Code yêu cầu đăng nhập GitHub. Đăng nhập bằng tài khoản có quyền push vào `KhanhPhung2005/gira-code`.
3. Gắn nhãn **tất cả** commit, dựa trên nội dung thật của từng commit.
4. *(Nếu có thể)* Nhờ một bạn **không có quyền push** thử gắn nhãn trên máy của họ.

**Mong đợi**
- Tài khoản có quyền: nhãn được lưu và hiện trạng thái đã gắn.
- Tài khoản không có quyền: bị từ chối, lỗi 403.
- Token GitHub **không xuất hiện** trong terminal backend.

📸 `TC_ACC_12a_labeling.png`, `TC_ACC_12b_backend_log.png` (cho thấy log không có token).

### TC_ACC_13: Tính xác suất v5 (FR-19)
**Bước làm**
1. Khi **chưa** gắn đủ nhãn, bấm **Compute probability**.
2. Gắn đủ nhãn, rồi bấm lại.

**Mong đợi**
- Chưa đủ nhãn: báo thiếu nhãn (LABELS_INSUFFICIENT), kèm số đã gắn trên số cần gắn.
- Đủ nhãn:
  - thẻ hiện **VALIDATED ON HOLDOUT v5** và badge vàng **NOT CALIBRATED IN HUMAN-LABEL PILOT A1**;
  - tỷ lệ của repo kèm **khoảng 90%**;
  - bảng xác suất từng file, file churn cao có xác suất cao hơn;
  - đoạn mô tả nêu cả kết quả holdout v5 (ECE 0.018) lẫn pilot A1 (ECE 0.155); **không** có câu hay badge nào nhắc đến risk score

📸 `TC_ACC_13a_insufficient.png`, `TC_ACC_13b_probability.png`.

### TC_ACC_14: Xử lý lỗi khi backend tắt (NFR)
**Bước làm**
1. Ở terminal backend, bấm `Ctrl+C`.
2. Trong VS Code, thử **GIRA: Scan**.
3. Khởi động lại backend (bước 0.5) rồi bấm **Reload** ở tab 1.

**Mong đợi**
- Backend tắt: báo lỗi kết nối rõ ràng (**Not connected** hoặc **Connection/scan error**), extension **không bị treo**.
- Bật lại: kết nối lại bình thường. Report cũ vẫn xem được, và scan lại cùng commit cho kết quả giống hệt (dùng lại cache).

📸 `TC_ACC_14a_offline.png`, `TC_ACC_14b_reconnected.png`.

### TC_ACC_15: Sai token (NFR-08)
**Bước làm**
1. Chạy **GIRA: Set Session Token** và nhập một chuỗi sai, ví dụ `abc`.
2. Thử Scan.
3. Đặt lại token đúng.

**Mong đợi**
- Token sai: báo **Token needed** hoặc lỗi xác thực, không scan được.
- Token đúng: hoạt động lại bình thường.

📸 `TC_ACC_15_bad_token.png`.

### TC_ACC_16: Code Health và hotspot (thay cho risk_score)
**Bước làm**
1. Scan repo từ dashboard (backend đã khởi động lại với code mới).
2. Ở tab **Analysis result**, xem cột **Code health** và badge **Code health (rule-based): N hotspots**.
3. Bấm **Order by → Hotspots (churn + code health)**.
4. Bấm **Inspect** ở một file có điểm dưới 8.
5. Xuất CSV.

**Mong đợi**
- Mỗi file Python có điểm từ 1,0 đến 10,0. Màu xanh là healthy (≥ 8), vàng là warning (4 đến dưới 8), đỏ là alert (< 4).
- File hotspot ghi `· Hotspot` và đứng đầu khi sắp theo Hotspots. Hotspot là file nằm trong top 20% churn và có điểm dưới 8.
- Đoạn giải thích ghi rõ điểm theo quy tắc (`code-health-rules-v1`), **không phải xác suất lỗi** và chưa được kiểm chứng.
- Màn hình Inspect liệt kê lý do bị trừ điểm, ví dụ `parse (line 12): complexity 18 ≥ 15 (−2)`.
- CSV có schema `gira-report-csv-v4`, có các cột `code_health`, `code_health_level`, `hotspot` và `code_health_policy`. Không có cột `risk_score`.

📸 `TC_ACC_16_code_health.png`.

---

## Phần 2. Bảng tổng hợp kết quả

Điền bảng này sau khi chạy xong, rồi chép sang file Excel (xem Phần 3).

| ID | Chức năng | FR/NFR | Kết quả thực tế (ngắn) | Pass/Fail | Ảnh |
|---|---|---|---|---|---|
| TC_ACC_00 | Test tự động | — | | | 00_tests |
| TC_ACC_01 | Kết nối, trạng thái | FR-11, NFR-08 | | | 01_setup |
| TC_ACC_02 | Scan local | FR-01→04 | | | 02a, 02b |
| TC_ACC_03 | Xếp hạng churn | FR-08, 09, 17 | | | 03 |
| TC_ACC_04 | ML rank_v6 | — (thử nghiệm) | | | 04a, 04b |
| TC_ACC_05 | Hàm phức tạp | FR-14, 15 | | | 05 |
| TC_ACC_06 | Chú thích editor | FR-16 | | | 06 |
| TC_ACC_07 | Ẩn khi code khác | FR-16, NFR-06 | | | 07 |
| TC_ACC_08 | Cảnh báo code | FR-20 | | | 08 |
| TC_ACC_09 | Xuất CSV | FR-17 | | | 09 |
| TC_ACC_10 | Scan GitHub URL | FR-18 | | | 10a, 10b |
| TC_ACC_11 | Danh sách commit | FR-19 | | | 11 |
| TC_ACC_12 | Gắn nhãn, phân quyền | FR-19, NFR-07 | | | 12a, 12b |
| TC_ACC_13 | Xác suất v5 | FR-19 | | | 13a, 13b |
| TC_ACC_14 | Backend tắt | NFR | | | 14a, 14b |
| TC_ACC_15 | Sai token | NFR-08 | | | 15 |
| TC_ACC_16 | Code Health, hotspot | FR-08, FR-17 | | | 16 |

**Khi một case bị Fail**, ghi đủ 4 thông tin:
1. bước nào hỏng;
2. thông báo lỗi chính xác (chụp ảnh);
3. log ở terminal backend (chép đoạn cuối, xoá token nếu có);
4. đã thử lại chưa, và lần thử lại có hỏng nữa không.

Gửi lại thông tin này để sửa. **Không sửa tay** các file trong `PROTOCOL.sha256` hay file model.

---

## Phần 3. Ghi vào file Test Case Excel

File có sẵn: `D:\CAPSTONE\Tài Liệu\C1_TestCase_Sprint*.xlsx`. Các cột gồm: **ID · Test case Description · Test case Procedure · Expected Output · Actual Result · Result · Test Date**.

1. Tạo bản sao **`C1_TestCase_Acceptance_V1.0.xlsx`**, giữ nguyên các file cũ.
2. Mỗi TC_ACC_xx là một dòng:
   - **Description:** tên test case.
   - **Procedure:** các bước làm, chép từ Phần 1.
   - **Expected Output:** phần "Mong đợi".
   - **Actual Result:** điều bạn thấy thật, kèm tên ảnh.
   - **Result:** Pass hoặc Fail.
   - **Test Date:** ngày chạy.
3. Ở phần thông tin chung, ghi **mã commit** và **phiên bản VSIX** (0.3.0).

> ⚠️ File `C1_TestCase_Sprint3_V1.0_.xlsx` hiện mô tả mô hình **Random Forest 12 đặc trưng**. Mô hình này **không được dùng** trong bản hiện tại: RF không vượt churn, và schema hiện là 13 đặc trưng. Cần sửa các case đó thành **Not applicable / superseded** kèm lý do, hoặc thay bằng case cho churn ranking, v5 và rank_v6. Nếu không, hội đồng sẽ thấy Test Case mâu thuẫn với Proposal.

---

## Phần 4. Sau khi xong

1. Nén thư mục `D:\CAPSTONE\acceptance_2026-11` (ảnh và CSV) làm bằng chứng.
2. Cập nhật Proposal: đổi *"manual acceptance pending"* thành *"manual acceptance passed on <ngày>, commit <sha>, 15/15 cases"*, hoặc ghi rõ số case Fail.
3. Ghi một dòng vào `GIRA_WORKLOG.md`.
