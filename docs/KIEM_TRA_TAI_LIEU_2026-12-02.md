# Kiểm tra tài liệu Capstone GIRA, ngày 02/12/2026

Phạm vi: 18 file `.docx`/`.xlsx` trong `D:\CAPSTONE\Document`.

Cách kiểm tra: trích chữ ra rồi đối chiếu ba nguồn:

1. **Proposal v1.3**, là tài liệu gốc (FR-01..FR-10, NFR-01..NFR-06).
2. **Code thật** trên `main` = `d3c34a8` (release 0.5.0).
3. Các tài liệu với nhau.

Mức độ:

- 🔴 **Nặng**: sai so với sản phẩm hoặc mâu thuẫn số liệu; dễ bị hỏi khi bảo vệ.
- 🟠 **Vừa**: lệch phiên bản, ngày, vai trò hoặc tham chiếu.
- 🟡 **Nhẹ**: chữ, định dạng.

Chưa kiểm tra: hình ảnh và sơ đồ trong file Word, số trang ở mục lục, định dạng trình bày.

---

## 0. Tóm tắt

| # | Tài liệu | Tình trạng | Lỗi chính |
|---|---|---|---|
| 1 | Proposal v1.3 | 🟢 Gần đúng | 3 lỗi nhỏ: ngày, mô tả secret |
| 2 | Project Plan v1.2 | 🟢 Đúng | Số liệu khớp (966 h × 5 USD = 4.830 USD; 94 ngày) |
| 3 | Sprint Backlog v1.0 | 🟠 | Không có dòng nào cho 0.5.0; người phụ trách lệch với Project Plan |
| 4 | Product Backlog v1.1 | 🟡 | Cột Sprint ghi "0.5.0" |
| 5 | User Stories v2.1 | 🟡 | Mục 1.2.2 còn ghi release 0.4.1 |
| 6 | Database Design v1.3 | 🟢 Đúng | Khớp `backend/storage.py`; chỉ lệch ngày |
| 7 | UI Design | 🔴 | Viết theo v0.4.0, thiếu tab Security; số phiên bản, ngày và tác giả sai |
| 8 | Test Plan v3.0 | 🔴 | Lịch sprint, mã FR/NFR, số test case, phiên bản Python đều sai |
| 9 | Test Case (FINAL, Print, Sprint 1-6) | 🔴 | Test các tính năng không có trong sản phẩm; số liệu mâu thuẫn với Proposal; không có test bảo mật 0.5.0 |
| 10 | Code Standard v1.1 | 🟠 | Dựa trên code 25/11; vai trò thành viên bị đảo; FR/PB cũ |
| 11 | Architecture Design v3.2 | 🔴 | Dùng bộ FR-01..FR-17 của Proposal v1.1; Python 3.10+; ghi repo "private"; thiếu phần bảo mật 0.5.0 |
| 12 | Meeting Minutes | 🔴 Thiếu | Thư mục `11.MEETING MINUTES` trống |
| 13 | Reflection | 🔴 Thiếu | Thư mục `12.REFLECTION` trống |

**Nên sửa trước:**

1. Test Case và Test Plan: con số 206 TC / 21 Fail mâu thuẫn trực tiếp với Proposal (144 tự động pass + 18 thủ công chưa chạy).
2. Architecture: bảng FR khác Proposal.
3. UI Design: thiếu tab Security.
4. Bổ sung Meeting Minutes và Reflection.

---

## 1. Lỗi chung, lặp ở nhiều file

| Lỗi | File bị | Đúng là |
|---|---|---|
| 🔴 Vai trò thành viên bị đảo: Nhật "Backend and Git Data Engineer", Dương "Frontend and Integration Engineer", Tú "QA and DevOps Engineer" | Code Standard (Table 4), Architecture (Table 4) | Theo Proposal Table 1: **Nhật = QA and DevOps**, **Dương = Backend and Git Data**, **Tú = Frontend and Integration** |
| 🟠 UI Design ghi tác giả là "Nguyễn Trọng Dương (Frontend & Integration Engineer)" | UI Design | Dương là Backend. Nếu Tú viết thì đổi tên; nếu Dương viết thì sửa chức danh |
| 🟠 Viết tắt GIRA sai: "Git-based Code Risk Analysis" hoặc "Git History-Based Defect Intelligence Engine" | Code Standard, Architecture, Test Plan | Chỉ dùng tên trong Proposal: *GIRA: Git History-Based Defect Prediction with VS Code Integration* |
| 🟠 Còn câu "draft prepared with AI assistance; requires team review" ở ô Author | Code Standard, Architecture | Đổi thành "GIRA Team (C1SE.74)" như các file khác, sau khi nhóm đã đọc lại |
| 🟠 Ngày dự án sai: 05/10 → 15/12 hoặc 05/10 → 03/12 | UI Design, Test Plan, Test Case | **03/09/2026 → 05/12/2026** (Proposal, Project Plan) |
| 🟠 Email mentor khác nhau: `vothuan@duytan.edu.vn`, số điện thoại "-" | Test Case FINAL, Print | `Vovanthuan@dtu.edu.vn`, 0943145345 (Proposal mục 3) |
| 🟠 Repo ghi "private repository" | Architecture (Table 1, 2) | Proposal ghi **public**. Thống nhất một cách |
| 🟠 Đường dẫn máy cá nhân `D:\CAP1 CHính\gira-code` xuất hiện trong nội dung và tiêu đề hình | UI Design, Test Plan, Test Case | Bỏ hoặc thay bằng "thư mục repository GIRA" |
| 🟡 Ngày phiên bản sớm hơn sự kiện được nhắc: Proposal v1.3 ghi 30/11 và DB Design v1.3 ghi 01/12, nhưng cả hai nhắc commit `d3c34a8` (merge lúc 22:57 ngày **02/12**) | Proposal, DB Design | Thêm dòng revision ngày 02/12, hoặc đổi ngày của dòng 1.3 |

---

## 2. Proposal v1.3 🟢

| Vị trí | Hiện ghi | Vấn đề / Đúng là |
|---|---|---|
| Revision 1.3 (30/11) | "Synced with release 0.5.0 (d3c34a8)" | 0.5.0 merge ngày 02/12. Thêm dòng 1.3 ngày 02/12 hoặc sửa ngày |
| Table 9 (Security checks) và 12.4 | "Secret values are never returned, only kind, file, line and length" | Với key nhà cung cấp, code có hiện **4 ký tự đầu** (vd `sk-p…(44 chars)`). Sửa thành "…only kind, file, line, length and, for provider keys, the first 4 characters" |
| 8.2 Assumptions | "Python 3.12+ and VS Code 1.85+" | ✔ Đúng với code (`MIN_PYTHON = 3.12`, `engines ^1.85.0`) |

Đã kiểm tra là đúng:

- 13 chỉ số (`FEATURE_NAMES`) và 4 rule cảnh báo.
- SQLite `user_version 2` với 3 bảng.
- CI chạy Python 3.15.
- Kết quả test 239 passed / 2 skipped và 117/117.
- Số ngày ở Table 10 (92, 35, 28, 94).
- Bandit 1.9.4, giới hạn 180 s.

---

## 3. Project Plan v1.2 🟢

Không thấy lỗi nội dung:

- Chi phí: 966 h × 5 USD = 4.830 USD, khớp tổng của Product Backlog.
- Bảng rủi ro quy đổi đúng P/I từ Proposal.
- Lịch khớp Proposal Table 10.

🟡 Nhỏ:

- Tiêu đề "3. Development Process" bị dính chữ "Figure 1: Scrum process description" hai lần (lỗi caption trong Word).
- Table 4: dòng "Communication among the group" là dòng nhóm, cần kiểm tra lại định dạng.

---

## 4. Sprint Backlog v1.0 (xlsx) 🟠

| Vị trí | Vấn đề | Cách sửa |
|---|---|---|
| Sheet Main, ô C9 | Tên release còn "GIRA release 0.4.1" | Đổi thành "GIRA release 0.5.0" |
| Cả file | **Không có task cho PB31 (Security warnings, 20 h) và PB32 (Leaked-secret check, 18 h)**. Không có giai đoạn 01-03/12 (Acceptance, Documentation & release 0.5.0) như Project Plan mục 1.7 | Thêm sheet hoặc mục "Release 0.5.0 / Acceptance" với các task design, code, test, thêm dòng vào Sprint Plan |
| Người phụ trách so với Project Plan / Proposal Table 10 | Sprint 2 ghi "Duong, Tu, Nhat" nhưng Phụng có 65 h (task 2.7, 2.13). Sprint 5 ghi "Tu, Duong, Nhat" nhưng Phụng làm 5.11, 5.13, 5.15. Sprint 6 ghi "All" nhưng Dương chỉ có 4,5 h | Sửa cột Owners trong Project Plan và Proposal theo thực tế, hoặc sửa Sprint Backlog |
| Nhật (QA/DevOps) code FastAPI service (2.14) và SQLite storage (2.15) | Không sai nếu đúng thực tế, nhưng lệch vai trò "Backend = Dương" | Kiểm tra lại cho khớp lịch sử commit |
| 6.2 "Create Test Case for Sprints 1-6 (v2.0)" | File test case hiện ghi V1.0, v2.0 và v3.0 lẫn lộn (xem mục 9) | Thống nhất một số phiên bản |
| Tổng giờ các sprint = 232+369+129+99+125+117 = **1.071 h** | Khác 966 h của Product Backlog, vì có thêm họp, tài liệu, test | Không sai, nhưng nên ghi chú để người chấm không thắc mắc |

---

## 5. Product Backlog v1.1 (xlsx) 🟡

- Cột **Sprint No** của PB31 và PB32 ghi `0.5.0` (là số phiên bản, không phải số sprint). Đổi thành "Release 0.5.0 (after Sprint 6)" hoặc một số sprint thống nhất với Sprint Backlog.
- ID PB1-PB30 là chữ cố định, PB31-PB32 là công thức `="PB" & ROW()-1`. Nên thống nhất một kiểu (nhẹ).
- PB32, tiêu chí 2: "Only the kind, file, line and length are shown" → bổ sung "4 ký tự đầu với key nhà cung cấp" (như Proposal).
- ✔ Tổng 966 h đúng.

---

## 6. User Stories v2.1 🟡

| Vị trí | Hiện ghi | Đúng là |
|---|---|---|
| 1.2.2 Solution | "VS Code extension with a local Python service (**release 0.4.1**)" | release **0.5.0**; thêm một gạch đầu dòng "advisory security checks (Bandit, leaked secrets)" |
| 2.32 Acceptance Criteria | "Only the kind, file, line and length are shown" | Như trên: key nhà cung cấp hiện 4 ký tự đầu. Có thể thêm marker `gira: ignore-secret` |
| 2.32 | "Findings are listed … in the Problems panel" | Đúng, nhưng mặc định ẩn file test (`gira.security.includeTestFiles = false`). Nên ghi rõ |

✔ Các story 2.1-2.31 khớp Product Backlog. Ngưỡng hotspot "top 20% churn và Code Health < 8" khớp `code_health.py`.

---

## 7. Database Design v1.3 🟢

✔ Đã đối chiếu `backend/storage.py`: 3 bảng, mọi cột, kiểu, ràng buộc, index `scans_cache` và `user_version 2` đều đúng. Đường dẫn `%LOCALAPPDATA%\GIRA\sprint2\…`, file lock, bộ nhớ đệm security tối đa 8 scan và quyền push/maintain/admin cũng đúng.

🟡 Chỉ có lỗi ngày (mục 1). Nhóm cũng nên kiểm tra lại hình *Table Relationship Diagram* vì mình không đọc được hình.

---

## 8. User Interface Design 🔴

| Vị trí | Vấn đề | Cách sửa |
|---|---|---|
| Trang bìa | "Version 2.0", tên file "v1.0", Revision có 1.0 và 1.2, **không có 2.0** | Thống nhất. Đề xuất v1.3 và đổi tên file |
| Project Information | Start 05-Oct-2026, End 15-Dec-2026; Reporting Period "15 Dec 2026" | 03/09/2026 → 05/12/2026; Reporting Period: December 2026 |
| Tác giả | Dương ghi là Frontend | Xem mục 1 |
| Toàn bộ nội dung | Viết theo **v0.4.0** với "6-tab" | Bản hiện tại 0.5.0 có **7 tab**: thêm `7. Security warnings` (badge `N SECRETS · N HIGH`). Sidebar cũng có nút thứ 7 (badge `BANDIT`) |
| **Thiếu màn hình** | Không có mô tả hay ảnh cho: **tab Security** (bảng Leaked secrets, cảnh báo file `.env`, bảng Bandit có lọc mức độ và "Include test files"), badge "Leaked secrets"/"Security (Bandit)" ở Analysis Report, cột Security trong bảng file, cảnh báo GIRA security và GIRA secrets trong Problems panel | Chụp ảnh 0.5.0, thêm mục 2.9 "Security warnings" có bảng Interaction Controls |
| **Thiếu** | Không có màn hình Code Warnings trong editor/Problems dù mục 1.2 có nhắc | Thêm một mục có ảnh |
| **Thiếu** | Không mô tả các setting mới (`gira.security.enabled`, `editorMinSeverity`, `includeTestFiles`) và lệnh `GIRA: Restart Backend` | Thêm bảng nhỏ |
| 1.4 / Top bar | Ghi header "[◎ GIRA DEFECT INTELLIGENCE] \| Backend local 127.0.0.1:8765 \| ● Connected \| …" | Từ 0.4.1 header hiện trạng thái kết nối ngắn (commit `449a647`). Chụp lại ảnh đúng |
| 2.7 | "GitHub OAuth push permission" | Code dùng đăng nhập GitHub của VS Code để kiểm tra quyền push/maintain/admin. Viết "GitHub sign-in in VS Code (push, maintain or admin permission)" |
| Tất cả caption | "captured from GIRA v0.4.0 (D:\CAP1 CHính\gira-code)" | Đổi sang 0.5.0, bỏ đường dẫn cá nhân |

---

## 9. Test Plan v3.0 🔴

| Vị trí | Hiện ghi | Đúng là |
|---|---|---|
| Revision 3.0 | "132 total test cases across Sprint 1-3 (119 Pass, 13 Fail)" | Thân bài lại ghi 206 TC (185/21). Hai con số tự mâu thuẫn |
| Purpose, Scope, Exit criteria | 206 TC, 185 Pass, **21 Fail** | Proposal và Project Plan ghi "**144 automated test cases pass; 18 manual cases still to be run**". Phải thống nhất một bộ số có bằng chứng |
| Scope | Sprint 1-6 "from October 5, 2026 to December 3, 2026" | Sprint 1 bắt đầu **03/09/2026** |
| IV. Test Schedule | Sprint 1: 05-14/10, Sprint 2: 15-24/10, Sprint 3: 25/10-03/11 … mỗi sprint 10 ngày | Theo Project Plan: S1 03/09-07/10, S2 08/10-04/11, S3 05-11/11, S4 12-18/11, S5 19-25/11, S6 26-30/11, Acceptance 01-03/12. **Làm lại cả bảng** |
| Nội dung từng sprint trong lịch | S2 có "ML Pilot … (0.0 - 1.0)", "4 KPI cards"; S3 có "Data Feasibility"; S4 có "VS Code Scan Entry Point" | Không khớp nội dung sprint trong Project Plan (S3 = Dataset/Label; S4 = Baselines/LR-RF/v5/Integration; S5 = Function priority/Editor/Code warnings/CSV/GitHub URL; S6 = Code Health/Review tiers/CI/Releases) |
| Mã yêu cầu | FR-11, FR-14, FR-15, **NFR-07**; FE05 "(FR-04, FR-15)"; NFR-06 = Transparency | Proposal v1.3 chỉ có **FR-01..FR-10, NFR-01..NFR-06**. FR-04 là *dataset* (không phải AST); Transparency là **NFR-04**; NFR-06 là Maintainability; không có NFR-07 |
| 2.2 | "Compute **12** file features" | **13** |
| 2.3 | "CC >= 10 high risk" | Ngưỡng `GIRA_COMPLEX_FUNCTION` là **15** (`gira.complexityWarningThreshold = 15`) |
| Entry criteria, Environment | "Python 3.12/3.11", "VS Code 1.95+", "Node v20", "FastAPI 0.115" | **Python 3.12+** (3.11 không chạy được), VS Code **1.85+**, CI dùng Node **24**, FastAPI **0.143.2** |
| References | "GIRA Project Proposal Document v1.2" | **v1.3** |
| Deliverables | `gira-0.4.0.vsix` | `gira-0.5.0` (file đã đóng gói: `gira-0.5.0-code-warnings.vsix`) |
| **Thiếu** | Không có tính năng kiểm thử cho **Security warnings (Bandit)** và **Leaked-secret check** | Thêm FE16 và FE17 cùng lịch test cho 0.5.0 |
| **Thiếu** | Không có Docker clean-machine check (17/17) và chưa có kiểm thử trên máy sạch bằng VS Code desktop | Thêm vào Test Deliverables / Exit criteria |
| Bảng thuật ngữ | GIRA = "Git History-Based Defect Intelligence Engine…" | Xem mục 1 |

---

## 10. Test Case (FINAL.docx, Print.docx, Sprint1-6.xlsx) 🔴

Đây là phần dễ bị hỏi nhất khi bảo vệ.

| Vấn đề | Chi tiết | Cách sửa |
|---|---|---|
| **Test tính năng không có trong bản phát hành** | Module "FE06-TM: Interactive Hotspot **Treemap & Heatmap**" (chỉ có trong prototype cũ `App.tsx`, không đóng gói), "FE04-RC: Defect **Risk Category** Classification & Badges", "FE12-PR: **Continuous Defect Probability Scoring (0.0-1.0)**", "FE12-ML: Random Forest Classification Model" (RF chỉ chạy offline và đã không được chọn), "7-Step Pipeline Animation" | Bỏ, hoặc chuyển sang mục "Prototype – not released". Thay bằng test cho tính năng thật: Code Health/Hotspots, Review tiers, v5 probability khi có nhãn, rank_v6 experimental |
| **Số liệu không tin được** | Gần như **mọi module có đúng 1 Fail**, 22 module, tổng 185/21/206 | Đối chiếu kết quả chạy thật. Proposal ghi 144 test tự động pass và 18 test thủ công chưa chạy. Nếu Fail là thật thì cần mã lỗi và bằng chứng; nếu không thì phải sửa |
| Mâu thuẫn với Proposal và Project Plan | 206 TC (21 Fail) và "144 automated pass + 18 manual pending" | Chọn một bộ số, sửa cả Proposal mục 14, Project Plan mục 1.3 và Test Plan |
| **Thiếu test 0.5.0** | Không có test case nào cho Bandit, leaked secrets, tab Security, setting `gira.security.*`, lỗi `BANDIT_NOT_INSTALLED`, hay sửa lỗi EPERM khi cài đè VSIX | Thêm module "Security warnings & leaked secrets" (gợi ý ở cuối file) |
| Phiên bản | FINAL ghi "Version (v2.0)", Print ghi "Version 2.0", Document code ghi "v3.0", các file sprint ghi "V1.0", Sprint Backlog ghi "v2.0" | Thống nhất |
| Bản phát hành được test | "VS Code Extension v0.4.0", "gira-0.4.0.vsix", "nâng cấp từ 0.2.9 lên 0.4.0" | Cập nhật lên 0.5.0 (ID mới `gira-c1se74.gira-git-analysis`) |
| Chữ ký | Ngày ký 04-05/11/2026 trên tài liệu ngày 02/12/2026 | Để trống hoặc ký lại |
| Vai trò | Print ghi Tú là "Scrum Master / QA Lead" | Theo Proposal, QA là **Nhật**. Thống nhất |
| Tester | Module Treemap ghi "Tester: Khanh Phung" | Ghi lại đúng người đã chạy thật |
| Ngày dự án / mentor | Xem mục 1 | |

---

## 11. Code Standard v1.1 🟠

| Vị trí | Hiện ghi | Đúng là |
|---|---|---|
| Table 2 / Revision | Filename "C1SE.74_CodeStandard_GIRA_**v1.0**.docx"; Revision chỉ có 1.0 (25/11) | File là v1.1. Thêm dòng 1.1 và đổi tên trong bảng |
| 1.1 | Rule lấy từ commit `ee7d0a9` (25/11) | Cập nhật lên `d3c34a8` (0.5.0) |
| 1.3 | "FR-01 to FR-17, NFR-01 to NFR-10 … Proposal v1.1 … PB01 to PB27"; tham chiếu Architecture **v3.0** | **FR-01..FR-10, NFR-01..NFR-06 (Proposal v1.3)**, **PB1..PB32**, Architecture **v3.2** |
| 2.1.2 | "Pilot scoring, research labeling and **risk_score** enablement are activated only by flags" | risk_score và research labeling đã bị bỏ (Architecture v3.2 ghi rõ). Sửa câu |
| **Thiếu** | Không có `security_scan.py`, `secret_scan.py`, `SecurityScanError` (BANDIT_NOT_INSTALLED, SECURITY_TIMEOUT, SECURITY_FAILED), route `/security`, `backendLauncher.ts`, `security.ts` | Thêm vào bảng ví dụ và mục lỗi |
| 2.3 Navigation | Tab state "(setup, progress, report, inspection, diagnostics, labels)" | Thêm **security** |
| 3.1 Branch Naming | Không có `release/<version>` | Đang dùng `release/0.4.1`, `release/0.5.0`. Thêm vào bảng |
| 3.2 Commit types | "feat, fix, docs, ci, chore, merge" | Lịch sử còn có **build, test, refactor**. Thêm vào |
| 2.4 | "The Dockerfile packages only the command-line history scanner" | Đã có thêm `docker/clean-machine` (kiểm tra máy sạch). Bổ sung |
| OI-11 | Python 3.15 vs 3.12 chưa thống nhất | Đã chốt: **người dùng 3.12+, CI 3.15**. Đóng OI-11 |
| OI-13 | "Project Plan v1.2 names radon…" | Project Plan v1.2 mới (01/12) không còn radon. Đóng hoặc xoá |
| OI-01 | "SRS was not supplied … PB01 to PB27" | Đã có User Stories v2.1 và Product Backlog v1.1. Cập nhật |
| References [13]-[16] | Architecture v3.0; Proposal v1.1 (02 Oct); Project Plan v1.2 (**03 Oct**); "GIRA_Product_and_Sprint_Backlog.xlsx" | Architecture v3.2; Proposal v1.3; Project Plan v1.2 (**01 Dec**); `C1SE.74_ProductBacklog_GIRA_v1.1.xlsx`, `C1SE.74_SprintBacklog_GIRA_v1.0.xlsx` |
| Vai trò, Author | Xem mục 1 | |

Vẫn đúng với code: `.editorconfig` vẫn chứa chữ README (OI-04); chưa có linter (OI-03).

---

## 12. Architecture Design v3.2 🔴

| Vị trí | Hiện ghi | Đúng là |
|---|---|---|
| Revision 3.2 | Căn theo `32cb619` (0.4.0) | Cập nhật lên `d3c34a8` (0.5.0) |
| **Table 7 (FR) và bảng NFR** | Dùng **FR-01..FR-17, NFR-01..NFR-10 của Proposal v1.1**, nhưng FR-07 lại nói theo v1.3 | Proposal v1.3 chỉ có **FR-01..FR-10** với nghĩa mới (vd FR-03 = 13 metrics, FR-05 = train LR/RF, FR-08 = editor + security warnings), và **NFR-01..NFR-06**. Làm lại Table 7, bảng NFR và bảng traceability (dòng ~737-758) |
| Phiên bản Python người dùng | "Python **3.10** or later" (UC01, Backend launcher, ADR-01, OI-08) | **Python 3.12+** (`MIN_PYTHON = [3, 12]` trong `backendLauncher.ts`) |
| Backlog reference | "six **14-day** sprints, 03 Sep-25 Nov 2026 … Must **906 h**" | Theo Project Plan: S1 35 ngày, S2 28 ngày, S3-S5 mỗi sprint 7 ngày, S6 5 ngày; tổng backlog **966 h** |
| Tài liệu tham chiếu | Proposal v1.1 (02 Oct), Project Plan v1.2 (**03 Oct**) | Proposal **v1.3**, Project Plan v1.2 (**01 Dec**) |
| FR-06 / OI-16 | "LR/RF comparison with dummy and churn baselines is **not evidenced**" | Proposal 6.5 ghi đã làm (leave-repository-out, holdout v5-v7). Sửa thành Existing (offline) hoặc ghi bằng chứng |
| OI-16 | "Proposal states no feature count (team notes say twelve)" | Proposal v1.3 đã ghi **13**. Đóng OI-16 |
| Table 1, 2 | "private repository" | Xem mục 1 |
| QA03 | "the user must copy the token once" | Từ 0.4.0 extension tự sinh token khi tự chạy backend. Chỉ phải copy khi chạy backend bằng tay |
| NFR-10 | "the user starts the local service manually" | Mặc định extension tự chạy backend (`gira.backend.autoStart = true`) |
| Scan routes (dòng ~530) | health, repository, scans, status, result, functions, source, findings, code-health | Còn thiếu `/review-priority`, `/ml-ranking`, `/bugfix-candidates`, `/defect-probability`, **`/security`** |
| **Thiếu hoàn toàn** | Không có component hay quyết định kiến trúc cho **security check 0.5.0**: `security_scan.py` (Bandit chạy tiến trình con, 180 s), `secret_scan.py` (đọc mọi file của commit bằng `git cat-file --batch`, giới hạn 50.000 file / 64 MiB, không trả giá trị secret), cache 8 scan trong bộ nhớ, diagnostics "GIRA security" và "GIRA secrets" | Thêm component, một ADR (vd ADR-13 "Advisory security checks, not part of ranking"), một quality scenario cho security, và cập nhật deployment view (Bandit được cài trong venv riêng) |
| Thiếu | Không nhắc release 0.4.1 (pin package), 0.5.0 (ID `gira-git-analysis`, sửa EPERM: backend chạy với cwd ở storage) | Bổ sung vào Deployment View |
| Author / Reporting period | "draft prepared with AI assistance"; "November 2026" | Xem mục 1; đổi thành December 2026 |

---

## 13. Tài liệu còn thiếu 🔴

Mẫu C1SE.83 trong `D:\CAPSTONE\Capstone_Doctument` có **13 loại**. GIRA đang thiếu:

| Thư mục | Trạng thái | Cần làm |
|---|---|---|
| `11.MEETING MINUTES` | **Trống** | Lập biên bản họp theo mẫu `C1SE.83_MeetingMinute_EduQuiz_v8.0.docx` (planning, review, retrospective mỗi sprint; buổi họp với mentor). Chỉ ghi những buổi họp có thật |
| `12.REFLECTION` | **Trống** | Viết theo mẫu `C1SE.83_Reflection_EduQuiz_v5.0.docx` (mỗi thành viên tự viết) |
| `4.PRODUCT BACKLOG` | Chỉ có `.xlsx` | Mẫu có thêm bản `.docx`. Hỏi mentor có cần không |

Hai tài liệu này phải do nhóm tự viết từ sự kiện thật. Không nên tự sinh nội dung.

---

## 14. Ngoài tài liệu (Git), để biết

- Nhánh `develop` **chưa có** 3 commit của 0.5.0 (`f83f085`, `a5b555a`, `233a293`). PR #25 merge thẳng vào `main`. Nên mở PR `main → develop` để đồng bộ.
- Tag `v0.4.1` chỉ có trên máy (chưa push) và đang trỏ vào commit merge #23, nơi `package.json` còn **0.4.0**. Nếu cần tag thì nên tạo lại trên `a5012d5`.

---

## 15. Gợi ý test case cho 0.5.0

Dùng để bổ sung mục 10. **Phải chạy thật rồi mới ghi Pass/Fail.**

| ID gợi ý | Kiểm tra | Bằng chứng tự động đã có |
|---|---|---|
| TC_SEC_01 | Bandit tìm B602, B307, B301, B105 đúng file và dòng; file sạch không có cảnh báo | `test_security_scan.py::test_bandit_finds_known_insecure_patterns…` |
| TC_SEC_02 | File có coding cookie latin-1, file mất hoặc lỗi cú pháp được liệt kê là `SOURCE_UNAVAILABLE` / `PARSE_FAILED` | `test_coding_cookie_is_honoured…` |
| TC_SEC_03 | Thiếu Bandit: tab Security báo `BANDIT_NOT_INSTALLED`, phần secret vẫn chạy | `test_security_route_reports_a_missing_bandit`; `security.test.cjs` |
| TC_SEC_04 | Key OpenAI, GitHub, AWS và private key được phát hiện, JSON **không chứa giá trị** | `test_secret_scan.py::test_provider_keys…` |
| TC_SEC_05 | Placeholder (`your-api-key-here`, `${TOKEN}`, `changeme`, `demo-…`) và marker `pragma: allowlist secret` không bị báo | `test_generic_assignments_need_a_random_looking_value` |
| TC_SEC_06 | `.env` đã commit được cảnh báo; `.env.example` thì không | `test_committed_env_files_and_database_urls` |
| TC_SEC_07 | Bỏ qua file nhị phân, file lock và file > 512 KiB | `test_whole_commit_summary_skips…` |
| TC_SEC_08 | Setting `editorMinSeverity` (high/medium/low) và `includeTestFiles` đổi kết quả trong Problems panel | Thủ công (VS Code) |
| TC_SEC_09 | Tab 7 hiện "Leaked secrets" trước, rồi bảng Bandit có bộ lọc | Thủ công (VS Code) |
| TC_PKG_xx | Cài đè 0.5.0 lên bản cũ khi backend đang chạy không còn lỗi EPERM | `backend-launcher.test.cjs` (cwd = storage) + thủ công |
