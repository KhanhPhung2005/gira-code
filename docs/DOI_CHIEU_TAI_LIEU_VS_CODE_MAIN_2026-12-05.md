# Đối chiếu 13 tài liệu GIRA với source code nhánh main

- **Code dùng để đối chiếu:** `origin/main` = `4774d7e` (Merge PR #26, ngày 04/12/2026). Extension version là `0.5.1`, nội dung code giống hệt commit `c12fc7a`.
- **Tài liệu đối chiếu:** tất cả file hiện có trong `D:\CAPSTONE\Document\1.PROPOSAL` … `13.ARCHITECTURE DESIGN`.
- **Jira:** project `C7C1` (board 35), đọc ngày 05/12/2026: đủ 74/74 issue và 6 sprint. Chỉ đọc, không sửa gì trên Jira.
- **Kết quả chạy test trên main ngày 05/12/2026:**
  - `python -m pytest backend/tests -q`: **239 passed, 2 skipped**.
  - `npm --prefix extension test`: **122 tests, 122 pass, 0 fail**.
- **Cách đọc trích dẫn:** mọi đường dẫn `file:dòng` tính từ gốc repo trên main. Chỗ ghi "Không tìm thấy trong code đã cung cấp" nghĩa là đã tìm trong `backend/`, `extension/src/`, `extension/package.json` và `frontend/src/` nhưng không có.
- **Phạm vi:** báo cáo này chỉ liệt kê lỗi, **chưa sửa tài liệu nào**.

---

## 1. Tóm tắt nhanh

| Mức độ | Số lượng | Ý nghĩa |
|---|---|---|
| [CRITICAL] | **21** | Tài liệu mô tả sai hành vi của code, sai luồng, sai số liệu kiểm thử, hoặc lệch hẳn với Jira |
| [MINOR] | **40** | Sai chữ, sai version hoặc commit, thiếu chi tiết nhỏ, tài liệu lệch nhau |
| [UNVERIFIED] | **9** | Không kiểm chứng được vì thiếu file dữ liệu hoặc log (đã ghi rõ cần file gì) |

Số lỗi theo tài liệu:

| # | Tài liệu (file hiện tại) | CRITICAL | MINOR | UNVERIFIED | Nhận xét chung |
|---|---|---|---|---|---|
| 1 | Proposal v1.3 | 2 | 4 | 2 | Hình 2 (logical architecture) vẽ sai luồng; ghi main `d3c34a8`, 117/117 |
| 2 | Project Plan v1.2 | 1 | 2 | 0 | Ghi main `d3c34a8`, 117/117; không có 0.5.1 |
| 3 | Sprint Backlog v1.0 | 0 | 1 | 1 | Số giờ và ngày sprint khớp; không có 0.5.1 |
| 4 | Product Backlog v1.1 | 0 | 0 | 0 | PB1 đã sửa ngày 05/12, khớp code |
| 5 | User Stories v2.2 | 0 | 2 | 0 | Ghi commit `c12fc7a` thay vì main `4774d7e`; thư mục còn file cũ |
| 6 | Database Design v1.3 | 1 | 3 | 0 | Schema khớp từng cột; ERD vẽ sai quan hệ |
| 7 | UI Design v1.3 | 0 | 5 | 0 | Nhãn UI khớp gần hết; thiếu các trạng thái của 0.5.1 |
| 8 | Test Plan v3.1 | 2 | 2 | 1 | Số test case và số test extension lệch |
| 9 | Test Case FINAL / Print / Sprint1-6 xlsx | 9 | 5 | 3 | Nhiều mô tả sai hành vi code; bằng chứng "Verified (file)" không truy vết được |
| 10 | Code Standard v1.1 | 0 | 2 | 0 | Kiểm tra 50 tên hàm, lớp và hằng số: đều có thật; hình code khớp |
| 11 | Meeting Minutes v8.0 | 0 | 1 | 1 | Biên bản nhắc tới phiên bản hoặc tài liệu chưa tồn tại vào ngày họp |
| 12 | Reflection v5.0 | 0 | 0 | 0 | Số liệu khớp; vai trò thành viên khớp với Jira |
| 13 | Architecture Design v4_1 (và v4.0 cũ) | 3 | 9 | 0 | Hình 2, 4, 6 thiếu luồng Git root của 0.5.1 |
| 14 | **Jira C7C1** so với bộ tài liệu và code | 3 | 4 | 1 | Ngày sprint, trạng thái Sprint 5–6 và cách đánh số PB khác hẳn tài liệu |

---

## 2. Đối chiếu từng chữ

Chỉ liệt kê các chỗ **lệch, thiếu hoặc không kiểm chứng được**. Các chỗ đã khớp được tóm tắt ở cuối mục này, kèm bằng chứng.

### 2.1. Proposal v1.3

| Nội dung tài liệu | Thực tế trong code (file:dòng) | Trạng thái & mức độ |
|---|---|---|
| Mục 14 Deliverables, Bảng 9, revision 1.3: "release 0.5.0 (main d3c34a8) … extension 117/117" | main = `4774d7e` (PR #26, 04/12). `extension/package.json` version `0.5.1`. Chạy trên main: extension **122/122**, pytest 239 passed, 2 skipped | Lệch — **[CRITICAL]** |
| 11.2 lịch sử PR dừng ở #25 | `git log origin/main`: #26 `4774d7e` ngày 04/12 (Git root check, 0.5.1) | Thiếu — [MINOR] |
| 12.3 bước 1 (bật extension → start backend) | 0.5.1 kiểm tra Git root trước khi start backend: `extension/src/gitRoot.ts:33-46`, được gọi trong `extension.ts` | Thiếu bước — [MINOR] |
| Bìa và bảng tài liệu ghi "November 30, 2026" | Revision 1.3 ghi 02/12/2026 (trong chính tài liệu) | Lệch nội bộ — [MINOR] |
| 12.4: "Only hash-checked built-in models are loaded; user models are rejected" | Có `--pilot-model` nạp joblib do người dùng chỉ định, sau khi kiểm tra manifest, hash và schema: `backend/sprint2_api.py:61`, `backend/ml/predict_pilot.py:32-52`. Bảng 9 của chính Proposal mô tả đúng | Lệch — [MINOR] |
| Bảng 4: LRO churn 0.496 / LR 0.494 / RF 0.485-0.500; v5 recall 0.597, 1,471 file; v6 "CI includes 0"; 74.7%; rủi ro "10 of 20", "73 of 87" | Không tìm thấy trong code đã cung cấp. Repo chỉ có 0.747 cho pilot A1 (`docs/CAP_NHAT_TAI_LIEU_2026-11-24.md:32,135`) | [UNVERIFIED] — cần `holdout_v5/v6/v7_result.json` và kết quả LRO offline |
| v7 "12 repos" | Repo tự mâu thuẫn: `docs/ML_DO_CHINH_XAC_HOLDOUT_V6_V7.md:24` ghi 25 repo; `docs/CAP_NHAT_TAI_LIEU_2026-11-24.md:134` ghi 12 repo | [UNVERIFIED] — cần `holdout_v7_result.json` |

### 2.2. Project Plan v1.2

| Nội dung tài liệu | Thực tế trong code (file:dòng) | Trạng thái & mức độ |
|---|---|---|
| 1.3 Deliverable: "release 0.5.0 (main d3c34a8) … extension tests 117/117" | main `4774d7e`, 0.5.1, extension 122/122 (lần chạy 05/12) | Lệch — **[CRITICAL]** |
| Lịch 1.7 và bảng sprint không có 0.5.1 | `extension/CHANGELOG.md:3` "0.5.1 (2026-12-04)" | Thiếu — [MINOR] |
| Rủi ro: "refuse user-supplied models" | `--pilot-model`: `sprint2_api.py:61`, `predict_pilot.py:32-52` | Lệch — [MINOR] |

### 2.3. Sprint Backlog v1.0

| Nội dung tài liệu | Thực tế trong code (file:dòng) | Trạng thái & mức độ |
|---|---|---|
| Sheet Main: dòng "GIRA release 0.5.0" và "Release 0.5.0"; không có dòng 0.5.1 | `extension/CHANGELOG.md:3` (0.5.1, 04/12, Git root check) | Thiếu — [MINOR] |
| "Develop feature export for 20 Python repositories (PB12)", "label review sheets with UNKNOWN option (PB14)" | Repo chỉ có bước kiểm tra nhãn UNKNOWN (`backend/ml/evaluate_temporal.py:59`); script xuất dữ liệu và review sheet nằm ngoài repo | [UNVERIFIED] — cần các script nghiên cứu offline |

### 2.4. Product Backlog v1.1

Không phát hiện lệch. Đã sửa PB1 ngày 05/12. Ô J2 ghi "updated in extension 0.5.1", khớp `extension/package.json`.

### 2.5. User Stories v2.2

| Nội dung tài liệu | Thực tế trong code (file:dòng) | Trạng thái & mức độ |
|---|---|---|
| 1.1, mục 4 Conclude, mục 5 References: "commit c12fc7a (branch release/0.5.0)" | Nội dung code của `c12fc7a` giống `origin/main 4774d7e`, nhưng commit chính thức trên main là `4774d7e` | Lệch trích dẫn — [MINOR] |
| Thư mục `5.USER STORY` vẫn còn v2.1 và file mẫu SkinAid | — | Thừa file — [MINOR] |

### 2.6. Database Design v1.3

| Nội dung tài liệu | Thực tế trong code (file:dòng) | Trạng thái & mức độ |
|---|---|---|
| ERD: `scans` "1" — "N" `bugfix_labels` qua `repository_id` | `scans.repository_id` không phải khóa duy nhất: mỗi repository có nhiều scan, PK chỉ là `scan_id` (`backend/storage.py:78-79`). Không có khóa ngoại. Bên "1" là sai | Lệch — **[CRITICAL]** |
| ERD: `bugfix_labels` "1" — "N" `bugfix_label_events` | Khi xóa nhãn, dòng trong `bugfix_labels` bị DELETE nhưng events vẫn giữ (`storage.py:177-184`). Vì vậy quan hệ đúng là 0..1 : N, nối qua (`repository_id`, `commit_sha`) | Lệch — [MINOR] |
| "release 0.5.0", "commit d3c34a8", Bảng 4 version 0.5.0 | main `4774d7e` / 0.5.1 (`storage.py` không đổi từ `d3c34a8`) | Lệch trích dẫn — [MINOR] |
| 3.2: "sprint2_api.py is the only component that reads and writes the database" | GitHub import tạo app con có SQLite riêng (`backend/github_import.py:100-154`); label routes ghi qua ScanStore (`backend/label_routes.py:127`) | Lệch chữ — [MINOR] |

### 2.7. User Interface Design v1.3

| Nội dung tài liệu | Thực tế trong code (file:dòng) | Trạng thái & mức độ |
|---|---|---|
| Phiên bản "v0.5.0", "main branch, d3c34a8" (1.1, các mục 2.x, chú thích hình) | main `4774d7e` / 0.5.1 | Lệch — [MINOR] |
| Tab 1 không mô tả các trạng thái mới của 0.5.1 | `frontend/src/InspectorSetup.tsx:34-36` ('Not a Git repository', 'No commits yet', 'Git not found') và `:61-65` (ghi chú khi mở thư mục con) | Thiếu — [MINOR] |
| Bảng 7 #4: nút "ML rank_v6 (exp.)" | Chữ trên nút là `'ML rank_v6 (experimental)'` (`frontend/src/ConnectedApp.tsx:293`). "ML rank (exp.)" là tiêu đề cột (`:301`) | Sai chữ — [MINOR] |
| Bảng 12 / 2.8: badge sidebar "ISSUE" | `` `${m.warnings} ISSUES` `` (`extension/src/sidebar.ts:63`) | Sai chữ — [MINOR] |
| Bảng (Review Tier) #8: "TIER 1 · CHURN + ML AGREE, TIER 2, TIER 3" | `frontend/src/explain.ts:56-58`: 'Tier 2 · churn only' / 'Tier 2 · ML only'. Badge có CSS `text-transform: uppercase` (`index.css:67`). Tier 3 hiển thị dạng chữ xám, không phải badge (`ConnectedApp.tsx:309`) | Thiếu chữ — [MINOR] |

### 2.8. Test Plan v3.1

| Nội dung tài liệu | Thực tế trong code (file:dòng) | Trạng thái & mức độ |
|---|---|---|
| I.1, III.3, V.1, revision 3.1: "Test Case v3.0: 198 cases, 176 PASS, 22 manual" | Bộ Test Case hiện tại (FINAL, Print, Sprint1-6 xlsx) có **500 TC: 450 Pass, 37 Fail, 13 Pending** | Lệch giữa các tài liệu — **[CRITICAL]** |
| III.3, V.2: "extension 117/117" | Chạy trên main: **122/122** (`npm --prefix extension test`, thêm `git-root.test.cjs`). pytest 239 passed, 2 skipped là đúng | Lệch — **[CRITICAL]** |
| Release 0.5.0, `d3c34a8`, commit `233a293`; FE01 và FE15 không nhắc Git root check | main `4774d7e` / 0.5.1; `extension/src/gitRoot.ts` | Lệch — [MINOR] |
| Revision 3.1: "Docker clean-machine 17/17" cho 0.5.0 | Trên main, `docker/clean-machine/smoke_backend.py` có **18** lệnh `check(...)` (bước kiểm tra Bandit thêm ở `233a293`, dòng 132). Log 17/17 duy nhất là của lần chạy 0.4.1 (`docs/CLEAN_MACHINE_TEST_VI.md:155`) | Lệch — [MINOR] |
| "GitHub Actions run #12 on d3c34a8 (all three jobs green)" | Máy không có `gh`; repo không lưu log Actions | [UNVERIFIED] — cần trang hoặc log GitHub Actions run #12 |

### 2.9. Test Case (FINAL v3.0, Print, Sprint1-6 xlsx v1.0)

Ba bộ file có cùng 500 mã TC và cùng kết quả (đã so khớp tự động).

| Nội dung tài liệu | Thực tế trong code (file:dòng) | Trạng thái & mức độ |
|---|---|---|
| 450 TC "Pass": bước làm luôn là "1. Open GIRA repository… / 2. Execute <tên TC> / 3. Assert contract & output"; kết quả mong đợi là "<tên TC> executes accurately per Proposal v1.3 & v0.5.1 schema"; kết quả thực tế là "Verified (<file test>)" | Không có bước cụ thể, không có giá trị mong đợi. Mỗi file test được dùng làm bằng chứng cho nhiều TC hơn số test nó có:<br>• TC_S1_001–018 (18 TC) ← `inspector-context.test.cjs`, chỉ có **1** test<br>• TC_S1_021–040 (20 TC) ← `test_crlf_worktree.py`, **1** test<br>• TC_S2_076–S3_073 (39 TC) ← `dashboard.test.cjs`, 3 test<br>• TC_S5_048–068 (CSV, GitHub) ← `github-errors.test.cjs`, 1 test (dù đã có `csv.test.cjs`)<br>• TC_S6_001–022 ← `status.test.cjs`, 1 test (dù đã có `git-root.test.cjs`)<br>• TC_S6_048–064 (kiểm tra font, email mentor, ngày tháng) ← `test_api_contracts.py`<br>• McCabe ← `test_code_health.py` và Code Health ← `test_code_findings.py` bị đảo<br>Tổng số test tự động trên main là 361 (239 + 122), ít hơn 450 TC "Pass" | Bằng chứng không truy vết được — **[CRITICAL]** |
| TC_S3_032: nhãn có 3 giá trị bug_fix / non_bug / unsure | `LABELS = ("bugfix", "not_bugfix")` (`backend/bugfix_labels.py:31`); chỉ cho phép thêm `null` (`backend/label_routes.py:120-121`) | Sai — **[CRITICAL]** |
| TC_S5_001/011/012/024 và BUG_S5_A_01: "v5 mở khóa khi đủ 16 commit có nhãn" | Code yêu cầu gắn nhãn **mọi commit trong danh sách**, nếu thiếu thì trả `LABELS_INSUFFICIENT` (`bugfix_labels.py:220`). Không có hằng số 16 | Sai — **[CRITICAL]** |
| TC_S4_026: "Tier 3 (ML rank_v6 Top 20% only)"; TC_S4_025: "Tier 2 (Churn Top 20% only)" | Tier 2 = chỉ có trong **một** trong hai danh sách (churn hoặc ML); Tier 3 = **không có** trong cả hai (`frontend/src/explain.ts:50-58`, `ConnectedApp.tsx:297`, `extension/src/csv.ts:16`) | Sai — **[CRITICAL]** |
| TC_S2_052: "3 tables (scans, scan_files, bugfix_labels)" | 3 bảng là `scans`, `bugfix_labels`, `bugfix_label_events` (`backend/storage.py:78,92,102`) | Sai — **[CRITICAL]** |
| TC_S2_071: "SQLite WAL journal mode enabled" | Không tìm thấy trong code đã cung cấp (không có `journal_mode` hay `WAL`) | Không có trong code — **[CRITICAL]** |
| TC_S2_068: "GET /api/v1/scans/{id}/files" | Không có route này. Danh sách route: `sprint2_api.py:107-392`, `scoring_routes.py:24,47,67`, `label_routes.py:89-131`, `api.py:60-138` | Không có trong code — **[CRITICAL]** |
| TC_S4_014: "Missing rank_v6.json raises MODEL_MISSING" | Không tìm thấy trong code đã cung cấp. Code chỉ có `MODEL_INVALID` (`backend/ml_ranking.py:49`) và `MODEL_CHANGED` | Không có trong code — **[CRITICAL]** |
| BUG_S1_C_01: "Repositories >10,000 commits truncate older history" | Code **không cắt** lịch sử: báo lỗi `HISTORY_LIMIT` (`backend/extraction.py:249-250`). Mặc định `max_commits=10000` (`sprint2_contracts.py:33`) | Sai hành vi — **[CRITICAL]** |
| TC_S2_076: badge "Holdout v6" | Badge là "VALIDATED ON HOLDOUT v5" (`ConnectedApp.tsx:381`); v6 chỉ có trong phần chữ | Sai chữ — [MINOR] |
| TC_S3_059: badge sidebar "READY" | Sidebar chỉ có CONFIG, RUNNING, ERROR, DONE, n FILES, n FUNCS, n ISSUES, LABEL, BANDIT (`extension/src/sidebar.ts:48-63`) | Sai chữ — [MINOR] |
| TC_S5_015: "Sign-out clears GitHub session" | Không tìm thấy trong code đã cung cấp (không có lệnh sign-out) | Không có trong code — [MINOR] |
| TC_S6_031: "Docker clean-machine 17/17" cho 0.5.1 | Script hiện có 18 bước kiểm tra (`smoke_backend.py:53-134`) | Lệch — [MINOR] |
| Mã tài liệu "C1SE.74_GIRA_TestCase_v3.0", ngày 03/12 | Các dòng TC ghi ngày 04/12; phần Notes ghi "v3.1" | Lệch nội bộ — [MINOR] |
| 37 TC "Fail" có mã BUG_* (ví dụ UNC chậm hơn 3 s, xuất CSV mất ~2.4 s với hơn 5,000 file, cảnh báo proxy) | Repo không có bug tracker hoặc log lỗi; mọi test tự động trên main đều pass. Một số mục là giới hạn có chủ đích, không phải lỗi: BUG_S4_A_01 `FAIL_KEEP_CHURN` (`ml_ranking.py:12,32`), BUG_S5_C_01 timeout 600 s (`github_import.py:16`) | [UNVERIFIED] — cần log, ảnh chụp hoặc issue của từng BUG |
| BUG_S4_A_02: "<5 product Python files show insufficient ML sample" | Không tìm thấy trong code đã cung cấp. Code có `TOO_FEW_FILES` khi có dưới 3 file (`ml_ranking.py:92`) | [UNVERIFIED] |

### 2.10. Code Standard v1.1

| Nội dung tài liệu | Thực tế trong code (file:dòng) | Trạng thái & mức độ |
|---|---|---|
| Mốc so sánh "main d3c34a8 / release 0.5.0"; tham chiếu Architecture v4.0 | main `4774d7e` / 0.5.1. File mới `extension/src/gitRoot.ts` cũng chạy `git`. Câu "Only GitReader … invokes Git for scans" chỉ đúng cho backend scan; `scan_history.py:52` có hàm `git()` riêng | Lệch — [MINOR] |
| "One component per PascalCase .tsx file in src/components/" | `ConnectedApp.tsx` và `InspectorSetup.tsx` nằm ở `frontend/src/`, không nằm trong `components/` | Lệch chữ — [MINOR] |

### 2.11. Meeting Minutes v8.0 (chỉ các câu liên quan code)

| Nội dung tài liệu | Thực tế trong code (file:dòng) | Trạng thái & mức độ |
|---|---|---|
| Họp 12/11: "Version 0.4.1 pins service dependencies…". Họp 24/11: "release 0.5.0". Họp 12/11 và 25/11 dẫn "clean machine test guide". Họp 13/10 và 14/10 dẫn "holdout v6 evaluation results" | `extension/CHANGELOG.md`: 0.4.1 ngày 2026-11-30, 0.5.0 ngày 2026-12-02. Guide được commit lần đầu ngày 2026-12-02 (`44d2b7b`). Holdout v6 ngày 2026-11-18 (`backend/review_priority.py:10`). Biên bản nhắc tới những thứ chưa có vào ngày họp (riêng 13/10 có ghi là "retrospective") | Lệch thời gian — [MINOR] |
| Nội dung thảo luận, người tham dự | Không phải code | [UNVERIFIED] — cần biên bản gốc hoặc ghi âm |

### 2.12. Reflection v5.0

| Nội dung tài liệu | Thực tế trong code (file:dòng) | Trạng thái & mức độ |
|---|---|---|
| Phần viết của từng người: Nhật (Git, backend), Dương (VS Code), Tú (QA, release) | **Khớp Jira**: Nhật được giao C7C1-12, 13, 15, 22, 38, 39, 44, 45 (chỉ số file, hàm, lưu scan, tính điểm, CSV); Tú được giao các việc test và review (C7C1-17, 24, 33, 47, 48, 53, 54, 55, 64, 65). Người lệch là các bảng vai trò ở tài liệu khác (xem 2.14, J6) | Khớp |

### 2.13. Architecture Design v4_1 (file mới của nhóm, 05/12) và v4.0 (cũ)

| Nội dung tài liệu | Thực tế trong code (file:dòng) | Trạng thái & mức độ |
|---|---|---|
| Ràng buộc kỹ thuật: "TypeScript 5.4" cho cả extension và dashboard | Extension `5.4.5`; dashboard `^5.6.3` (`frontend/package.json:25`) | Lệch — [MINOR] |
| E04/UC10 chỉ mô tả rank_v6 khi sai hash (MODEL_CHANGED, tắt route) | Nếu `v5_params.json` sai hash thì `LabelError MODEL_PARAMS_CHANGED` được raise trong `register_label_routes` (`label_routes.py:41`). Lời gọi ở `sprint2_api.py:420-421` không có try, nên **service không khởi động được** | Thiếu — [MINOR] |
| Bảng 5 dòng 11 dẫn User Stories v2.1 | Bản hiện hành là v2.2 | Lệch — [MINOR] |
| Thư mục 13 có 2 file: `C1SE.74_ArchitectureDesign_GIRA_v4.0.docx` (dẫn `d3c34a8`, không có gitRoot) và `C1SE_74_ArchitectureDesign_GIRA_v4_1.docx` | Tên file v4_1 khác quy ước (`C1SE.74_…_v4.1`); v4.0 đã lỗi thời | Thừa file, sai tên — [MINOR] |

### 2.14. Jira C7C1 (board 35) so với tài liệu và code

Nguồn: đọc ngày 05/12/2026, đủ 74/74 issue (C7C1-1 … C7C1-74) và trường Sprint của từng issue. Giờ trong Jira lưu theo UTC; bảng dưới đã đổi sang giờ Việt Nam (UTC+7).

| Nội dung tài liệu | Thực tế trong Jira (issue / sprint) và code | Trạng thái & mức độ |
|---|---|---|
| **J1.** Ngày sprint trong Project Plan, Sprint Backlog (sheet Main J9:K14), Test Plan (Bảng 3), Test Case xlsx (Test report), Proposal và User Stories:<br>S1 03/09–07/10 · S2 08/10–04/11 · S3 05/11–11/11 · S4 12/11–18/11 · S5 19/11–25/11 · S6 26/11–30/11 | Sprint trên Jira:<br>• Sprint 1: 05/10 22:54 – 14/10 00:00, closed<br>• Sprint 2: 15/10 23:23 – 24/10 00:00, closed<br>• Sprint 3: 25/10 23:29 – 03/11 00:00, closed<br>• Sprint 4: 01/12 00:19 – 06/12 23:59, closed<br>• Sprint 5: 01/12 00:39 – 07/12 23:59, **active**<br>• Sprint 6: 24/11 00:00 – 03/12 23:59, **future**<br>Mô tả issue còn ghi "Sprint dự kiến: 4 (04/11–13/11)", "5 (14/11–23/11)", "6 (24/11–03/12)" (ví dụ C7C1-37, 50, 62). Ghi chú thêm: AGENTS.md của repo ghi lịch 6 sprint bắt đầu 05/10/2026, giống Jira và khác tài liệu | Lệch — **[CRITICAL]** |
| **J2.** Sprint Backlog (sheet Main L9:L14) ghi cả 6 sprint "Done"; User Stories và Test Case coi Sprint 5–6 đã xong | Jira: Sprint 5 **active**, có 7 issue In Progress (C7C1-54, 55, 57, 59, 60, 61; C7C1-58 Done). Sprint 6 **future**, cả 13 issue C7C1-62…74 còn **To Do**. Trong khi đó code đã có kết quả của nhiều việc S6: đóng gói VSIX (`ci.yml:71-90`, `tools/build_connected_vsix.py`, ứng với C7C1-66), thử máy sạch (`docker/clean-machine/`, `docs/CLEAN_MACHINE_TEST_VI.md`, ứng với C7C1-67). Như vậy Jira chưa được cập nhật theo code, còn tài liệu thì báo Done mà không có trạng thái Jira đi kèm | Lệch — **[CRITICAL]** |
| **J3.** Product Backlog v1.1 đánh số PB1–PB32 (ví dụ PB27 = Review tiers, PB29 = Automatic backend start/VSIX, PB14 = Label review) | Mô tả issue trên Jira dùng **một bộ PB khác** (PB01–PB27). Ví dụ:<br>• C7C1-66 "Đóng gói VSIX" → PB27<br>• C7C1-37 "Chọn repo/commit và chạy Scan" → PB14, PB02<br>• C7C1-44 "Xuất CSV" → PB11<br>Theo Product Backlog v1.1, CSV là PB23 (theo Sprint Backlog "Develop CSV export (PB23)"). Không thể truy vết Jira ↔ Product Backlog | Lệch — **[CRITICAL]** |
| **J4.** Tài liệu (Sprint Backlog, Product Backlog, User Stories) có các hạng mục Code Health (PB26), review tiers/rank_v6 (PB27), nhãn bug-fix và v5 (PB17–18), GitHub URL (PB24), CI (PB28), Bandit/secret (PB31–32), Git root 0.5.1 | Code có đủ: `code_health.py`, `ml_ranking.py`, `label_routes.py`, `github_import.py`, `.github/workflows/ci.yml`, `security_scan.py`, `secret_scan.py`, `extension/src/gitRoot.ts`. Nhưng **không có issue Jira nào** có tóm tắt hoặc PB tương ứng (đã đọc cả 74 tóm tắt) | Thiếu trên Jira — [MINOR] |
| **J5.** Giờ ước lượng trong Sprint Backlog: S4 99 h, S5 125 h, S6 117 h | Tổng `timeoriginalestimate` trên Jira: S4 (C7C1-37…49) **162 h**, S5 (C7C1-50…61) **146 h**, S6 (C7C1-62…74) **138 h**. Sprint 1–3 trên Jira không có ước lượng | Lệch — [MINOR] |
| **J6.** Bảng vai trò trong Proposal, Test Case, Code Standard và Sprint Backlog: Nhật = QA & DevOps, Dương = Backend & Git Data, Tú = Frontend & Integration | Jira giao việc khác: Nhật làm backend và CSV (C7C1-12, 13, 15, 22, 31, 38, 39, 44, 45, 52, 59, 63); Tú làm test và review (C7C1-17, 24, 33, 47, 48, 53, 54, 55, 64, 65, 73). Git trên main: Phụng 79 commit, Dương 19, Nhật 1, Tú 1 | Lệch — [MINOR] |
| **J7.** Issue Done nhưng mô tả ghi "Trạng thái trong Excel khi xuất: Chưa xác minh" | C7C1-37…53, 56, 58 (Done) | Lệch nội bộ Jira — [MINOR] |
| **J8.** Ngày làm việc thật của Sprint 1–3 | Cả 74 issue đều được tạo ngày 01–02/11/2026. 17 issue được Resolved ngay ngày 01/11 (ví dụ C7C1-1 tạo 22:50, resolved 22:58), tức là nhập lại sau khi sprint đã đóng. Vì vậy Jira không chứng minh được thời điểm làm việc thật của Sprint 1–3 | [UNVERIFIED] — cần lịch sử commit theo từng task, hoặc board, ảnh chụp, biên bản họp tại thời điểm đó |

Ghi chú: Code Standard Bảng 10 nhắc tiền tố commit "C7C1-22". Issue C7C1-22 "Tính điểm, xếp hạng và giới hạn job" có thật trên Jira, và trong `git log origin/main` có đúng 1 commit mang khóa này — **Khớp**.

### 2.15. Những phần đã khớp (bằng chứng)

- **Architecture v4_1:**
  - Toàn bộ 35 mã lỗi đều có trong code.
  - Các giới hạn: poll 750 ms (`extension.ts:301-331`), health 15 s (`status.ts:27`), clone 600 s (`github_import.py:16`), +610 s (`extension.ts:301`), 32 MiB (`extraction.py:56`), 256 KiB / 413 (`sprint2_api.py:237-238`), Bandit 180 s (`security_scan.py:61`), cache 8 scan (`sprint2_api.py:297,334`).
  - Nhãn: 360 ngày, 20 commit mẫu, cửa sổ 90 ngày (`v5_params.json:9-11`); OAuth scope `repo` (`dashboard.ts:93`); TTL 600 (`bugfix_labels.py:72`).
  - Các status string (`review_priority.py:22`, `ml_ranking.py:26`, `code_health.py:21`, `security_scan.py:16`).
  - 7 tab (`ConnectedApp.tsx:232-238`); nguồn diagnostics `GIRA`, `GIRA security`, `GIRA secrets` (`codeWarnings.ts:111,188,192`).
  - Phiên bản thư viện (`extension/backend-requirements.txt`), CI (`ci.yml:31,54,79,82`), `vsce 4.1.1` (`tools/build_connected_vsix.py:11`).
- **Proposal:**
  - 13 feature (`sprint2_contracts.py:14-18`).
  - Input của rank_v6 và `fitted_on` 9432 / 678 / 20 (`backend/ml/rank_v6.json`).
  - v6: 1,499 file, 58.62% / 62.07%; v7: 1,444 file, 50.00% / 48.98% (`docs/ML_DO_CHINH_XAC_HOLDOUT_V6_V7.md:15-28`).
  - ECE 0.018 trên 13 repo (`docs/BUGFIX_LABELS_GUIDE_VI.md:37-39`).
  - Ngày các PR khớp `git log`.
- **Database:** mọi bảng, cột, kiểu dữ liệu, CHECK, index `scans_cache`, `user_version=2` khớp từng chữ với `storage.py:74-136`.
- **UI:** các nhãn Tab 1–7, màu sắc, font JetBrains Mono, giá trị mặc định của settings (`package.json:35-47`), ngưỡng CC >= 15 (`code_findings.py:6,42`).
- **Test Plan:**
  - Giới hạn leaked secrets: 50,000 file và 64 MiB (`sprint2_api.py:339-352`), 512 KiB và 2000 mục (`secret_scan.py:16-17`).
  - Hotspot khi điểm dưới 8.0 (`code_health.py:22`).
  - Quyền push / maintain / admin (`bugfix_labels.py:105`).
  - FastAPI 0.143.2, Bandit 1.9.4.
- **Test Case:** các TC sau khớp code:
  - `max_files` 2000 (`sprint2_contracts.py:34`).
  - Ngưỡng 1–1000 (`package.json:35`).
  - Mức trừ Code Health −3 / −2 / −1 và giới hạn điểm trong [1, 10] (`code_health.py:28-30,142`).
  - 4 rule cảnh báo (`code_findings.py:13-43`).
  - CSV `gira-report-csv-v4` và chặn công thức (`csv.ts:9,60`).
  - `interval90` (`bugfix_labels.py:233`).
  - Gợi ý secret chỉ hiện 4 ký tự đầu và độ dài (`secret_scan.py:56`).
  - Bandit B602, B307, B301, B105 (`test_security_scan.py:27`).
  - Baseline ngẫu nhiên 20.3% (`review_priority.py:26`).
  - `delta_ci95` [-0.022, 0.098] (`ml_ranking.py:32`).
- **Code Standard:**
  - 50/50 tên hàm, lớp và hằng số đều có thật.
  - Phiên bản thư viện khớp `requirements.lock.txt:16-31`.
  - `.gitattributes`, `.gitignore`, `Dockerfile:8,10` và `ci.yml` khớp.
  - Các nhánh Git được nhắc tới đều tồn tại.
- **Meeting Minutes / Reflection:**
  - 94 passed / 24 extension ngày 29/10 (`docs/SPRINT2_EVIDENCE.md:19`).
  - 87 / 1,499 và 94.20%; 51/87 = 58.62%; 49/98 = 50.00%.
  - Bản sửa lỗi EPERM nằm trong 0.5.0 (`extension/CHANGELOG.md:7-11`).

---

## 3. Đối chiếu từng Diagram

### 3.1. Proposal v1.3 — Figure 2 "GIRA logical architecture" → **Lệch [CRITICAL]**

| Bước/Node | Luồng thực tế (file:dòng) | Kết quả |
|---|---|---|
| REST API → Review Priority → Scan & Features | `POST /api/v1/scans` → `work()` chạy nền → `extract()` (`sprint2_api.py:153-178`, `:130-151`). Review priority chỉ **đọc báo cáo đã lưu** sau khi scan xong (`scoring_routes.py:24-40`) | **Lệch** (sai chiều và sai thứ tự) |
| Review Priority ↔ SQLite | Chỉ ScanStore (`storage.py`) đọc và ghi SQLite. `review_priority(report)` là hàm thuần, không đụng tới DB (`review_priority.py`) | **Lệch** |
| Code Health, Security (Bandit + secrets), Labels + v5, GitHub import, Git root check | `code_health.py`, `security_scan.py`, `secret_scan.py`, `label_routes.py`, `github_import.py`, `extension/src/gitRoot.ts` | **Thiếu bước** (thiếu 6 node) |

### 3.2. Proposal v1.3 — Figure 3 "System context" → Khớp (thiếu node nhỏ)

| Bước/Node | Luồng thực tế (file:dòng) | Kết quả |
|---|---|---|
| Developer ↔ GIRA ↔ Git / GitHub | `extraction.py` (Git), `github_import.py` (clone), `bugfix_labels.py:75` (GitHub API) | Khớp |
| PyPI (lần chạy đầu cài package) | Extension tạo venv riêng và cài bản pin từ PyPI (`docker/clean-machine/smoke_backend.py:60-62`, `extension/backend-requirements.txt`) | Thiếu bước — [MINOR] |

### 3.3. Project Plan v1.2 — Scrum process (ảnh jpg)

Đây là hình Scrum chung, không có node nào để đối chiếu với code.

### 3.4. Database Design v1.3 — Figure 1 "Table Relationship Diagram" → **Lệch**

| Bước/Node | Luồng thực tế (file:dòng) | Kết quả |
|---|---|---|
| Node `scans` / `bugfix_labels` / `bugfix_label_events` (cột) | `storage.py:78-111` | Khớp |
| Cạnh `scans` 1 — N `bugfix_labels` | Không có FK; `scans.repository_id` không duy nhất (`storage.py:78-79`) | **Lệch [CRITICAL]** |
| Cạnh `bugfix_labels` 1 — N `bugfix_label_events` | Xóa nhãn vẫn giữ events (`storage.py:177-184`), nên phía nhãn là 0..1 | Lệch [MINOR] |

### 3.5. UI Design v1.3 — Figures 1–10

Đây là ảnh chụp giao diện của 0.5.0, không phải sơ đồ luồng. Các nhãn trong ảnh đã đối chiếu ở mục 2.7. Ảnh **thiếu** 3 trạng thái mới của Tab 1 trong 0.5.1 (`InspectorSetup.tsx:34-36`) — [MINOR].

### 3.6. Test Plan v3.1, Test Case, Reflection, Meeting Minutes

Chỉ có logo trường, không có sơ đồ.

### 3.7. Code Standard v1.1 — Figures 1–5 (ảnh chụp code)

| Bước/Node | Luồng thực tế (file:dòng) | Kết quả |
|---|---|---|
| Fig 1: route review-priority và `ReviewPriorityError` | `scoring_routes.py:24-38`, `review_priority.py:31-35` | Khớp |
| Fig 2: cây thư mục | Các thư mục `backend/ml`, `schemas`, `fixtures`, `tests`, `extension/src`, `test`, `media`, `frontend/src`, `tools`, `docs` và `.github/workflows` đều có trên main | Khớp |
| Fig 3: hàm `request()` | `extension/src/client.ts:126-150` | Khớp |
| Fig 4: điều hướng tab và `InspectorSetup` | `frontend/src/ConnectedApp.tsx` (`nav`, `tab === 'setup'`) | Khớp |
| Fig 5: khởi tạo webview | `frontend/src/main-extension.tsx:1-8` | Khớp |

### 3.8. Jira C7C1

Board Jira không có sơ đồ. Phần đối chiếu sprint, trạng thái và PB nằm ở mục 2.14.

### 3.9. Architecture Design v4_1

**Figure 1 — System Context**

| Bước/Node | Luồng thực tế (file:dòng) | Kết quả |
|---|---|---|
| Developer, Tech Lead/PM/QA → GIRA (scan, xem báo cáo, xuất CSV, gắn nhãn) | `extension.ts` (các lệnh `gira.scan`, `gira.exportCsv`), `label_routes.py:115` | Khớp |
| GIRA ↔ Local Git Repository | `extraction.py:237,272`, `GitReader.run` | Khớp |
| GIRA ↔ GitHub (clone, kiểm tra quyền) | `github_import.py:138`, `bugfix_labels.py:75,105` | Khớp |
| Approved model artifact → GIRA (đọc lúc chạy) | `backend/ml/rank_v6.json`, kiểm tra SHA (`ml_ranking.py:25,45-46`) | Khớp |
| PyPI (cài package lần đầu) | `smoke_backend.py:60-62` | Thiếu bước — [MINOR] |

**Figure 2 — Module View of the VS Code Extension**

| Bước/Node | Luồng thực tế (file:dòng) | Kết quả |
|---|---|---|
| extension → backendLauncher, client, codeWarnings, dashboard, editorAnnotations, fileContext, report, sidebar, status, stub | Các lệnh import trong `extension/src/extension.ts` | Khớp |
| Node **gitRoot.ts** và cạnh extension.ts → gitRoot.ts → Git CLI | `extension.ts` import `gitRoot`; `gitRoot.ts:33-46` chạy `git rev-parse` | **Thiếu bước [CRITICAL]** (phần chữ và Bảng 34 có, hình thì không) |
| dashboard → csv, labels; labels → client; status → client | Các lệnh import trong từng file | Khớp |

**Figure 3 — Module View of the Local Analysis Service**

| Bước/Node | Luồng thực tế (file:dòng) | Kết quả |
|---|---|---|
| Mũi tên "atomic publish" từ Static Python analyzer → ScanStore | Việc ghi kết quả do scan job làm: `sprint2_api.py` `work()` → `store.update` (`:145`) | Lệch [MINOR] |
| Hộp GitHub import ghi "POST /github/repositories" | Route thật là `POST /api/v1/github/repositories` (`github_import.py:138`) | Lệch chữ [MINOR] |
| Hộp Leaked-secret ghi `advisory_not_validated` | `secret_scan()` chỉ trả `policy='secret-patterns-v1'`, không có status (`secret_scan.py:151`). Status đó là của Bandit (`security_scan.py:16`) và được gộp vào payload (`sprint2_api.py:376-385`) | Lệch chữ [MINOR] |

**Figure 4 — Component and Connector View**

| Bước/Node | Luồng thực tế (file:dòng) | Kết quả |
|---|---|---|
| Extension host → Local service (HTTP, Bearer) | `client.ts:126-150` | Khớp |
| Extension host → **git subprocess** (Git root check) | `gitRoot.ts:33-46`. Bảng 36 (C4) có mô tả, hình thì không | **Thiếu bước [CRITICAL]** |

**Figure 5 — Runtime Sequence of a Local Scan**

| Bước/Node | Luồng thực tế (file:dòng) | Kết quả |
|---|---|---|
| health → repository → POST /scans → 202 / 200 reuse → poll → result | `client.ts:163-185`; `sprint2_api.py:153-178` (REPOSITORY_MISMATCH, ScanReused 200, reserve, add_task, 202, SCAN_BUSY 409) | Khớp |

**Figure 6 — Deployment (Allocation) View**

| Bước/Node | Luồng thực tế (file:dòng) | Kết quả |
|---|---|---|
| Cạnh extension/VSIX → **Git CLI** | `gitRoot.ts` (0.5.1). Bảng 38 có ghi "locates the repository root for the extension" | **Thiếu bước [CRITICAL]** |
| Cạnh extension → start local service process | `backendLauncher.ts` (Bảng 38 ghi "Started by the extension") | Thiếu bước [MINOR] |
| Service → Git CLI, SQLite, GitHub | `extraction.py`, `storage.py`, `github_import.py` | Khớp |

---

## 4. Danh sách cần sửa & File code cần bổ sung

### 4.1. CRITICAL — sửa trước

| # | Tài liệu | Cần sửa thành (theo code) |
|---|---|---|
| C1 | Architecture v4_1, Fig 2 | Thêm node `gitRoot.ts` và các cạnh `extension.ts → gitRoot.ts → Git CLI` |
| C2 | Architecture v4_1, Fig 4 | Thêm connector `Extension host → git subprocess (rev-parse, Git root check)` |
| C3 | Architecture v4_1, Fig 6 | Thêm cạnh `VSIX/extension → Git CLI` |
| C4 | Proposal v1.3, Fig 2 | Vẽ lại: Extension → REST API → Scan job → Git/AST extraction → ScanStore/SQLite. Review Priority, ML, Code Health, Security và Labels/v5 **đọc** báo cáo đã lưu. Thêm GitHub import và Git root check |
| C5 | Proposal v1.3, mục 14, Bảng 9, revision | Đổi thành main `4774d7e`, extension 0.5.1, extension test 122/122, pytest 239 passed / 2 skipped (ngày chạy 05/12/2026) |
| C6 | Project Plan v1.2, mục 1.3 | Giống C5 |
| C7 | Database Design v1.3, ERD | `scans` — `bugfix_labels`: không có FK, nối logic qua `repository_id` (N : N theo repository) |
| C8 | Test Plan v3.1 | Thống nhất số test case với bộ Test Case hiện hành (hiện ghi 198, thực tế bộ file có 500) |
| C9 | Test Plan v3.1 | Đổi "extension 117/117" thành 122/122 trên `4774d7e` |
| C10 | Test Case (FINAL, Print, xlsx) | Viết lại bước làm và kết quả mong đợi cụ thể cho từng TC. Cột "Actual Result" phải ghi **tên test cụ thể** (ví dụ `test_security_scan.py::test_...`), hoặc ghi "Manual, chưa chạy". Không dùng một file có 1 test làm bằng chứng cho 18–39 TC |
| C11 | Test Case TC_S3_032 | Nhãn là `bugfix` / `not_bugfix` / `null` |
| C12 | Test Case TC_S5_001/011/012/024, BUG_S5_A_01 | v5 chỉ mở khi **mọi commit trong danh sách** đã có nhãn (`LABELS_INSUFFICIENT`), không có mốc 16 |
| C13 | Test Case TC_S4_025/026 | Tier 2 = churn only **hoặc** ML only; Tier 3 = không nằm trong top 20% nào |
| C14 | Test Case TC_S2_052 | 3 bảng: `scans`, `bugfix_labels`, `bugfix_label_events` |
| C15 | Test Case TC_S2_071 | Xóa TC, hoặc đổi thành "không dùng WAL" (code không bật WAL) |
| C16 | Test Case TC_S2_068 | Xóa TC, hoặc đổi sang route có thật (`/result` hoặc `/functions`) |
| C17 | Test Case TC_S4_014 | Đổi `MODEL_MISSING` thành hành vi thật (`MODEL_INVALID` / `MODEL_CHANGED`), hoặc xóa TC |
| C18 | Test Case BUG_S1_C_01 | Repo có hơn `max_commits` commit thì báo lỗi `HISTORY_LIMIT`, không cắt lịch sử |
| C19 | Jira ↔ toàn bộ tài liệu (J1) | **Đã quyết định 05/12/2026: lấy lịch Jira** (S1 05/10–14/10 … S6 24/11–03/12/2026, mỗi sprint 10 ngày; 04–05/12 dự phòng). **Đã sửa ngày** trong Sprint Backlog, Test Case Sprint 1–6, Proposal, Project Plan, Test Plan, Architecture, Code Standard, Database, UI Design, User Stories, Reflection, Test Case FINAL/Print. Chưa sửa ngày họp trong Meeting Minutes (biên bản, chờ bạn quyết) |
| C20 | Jira ↔ Sprint Backlog, User Stories, Test Case (J2) | **Đã quyết định 05/12/2026: giữ trạng thái theo Sprint Backlog** (Done, khớp code đã có VSIX và clean-machine). Trạng thái trên Jira bạn tự cập nhật nếu muốn |
| C21 | Jira ↔ Product Backlog (J3) | **Đã quyết định 05/12/2026: giữ mã PB1–PB32 của Product Backlog v1.1.** Mã PB01–PB27 trên Jira lấy từ danh sách cũ (outputsacklog_2026-10-31). Tài liệu không cần sửa |

### 4.2. MINOR

| # | Tài liệu | Cần sửa |
|---|---|---|
| M1 | Proposal | Thêm PR #26 vào 11.2 |
| M2 | Proposal | Thêm Git root check vào 12.3 |
| M3 | Proposal | Sửa ngày ở bìa và bảng tài liệu |
| M4 | Proposal | Sửa câu "user models are rejected" ở 12.4 |
| M5 | Project Plan | Thêm 0.5.1 (04/12) vào lịch |
| M6 | Project Plan | Sửa câu rủi ro "refuse user-supplied models" |
| M7 | Sprint Backlog | Thêm dòng 0.5.1 |
| M8 | User Stories v2.2 | Đổi trích dẫn sang main `4774d7e` |
| M9 | Thư mục 5 | Dọn v2.1 và file mẫu SkinAid (chờ bạn quyết định) |
| M10 | Database Design | Quan hệ labels ↔ events là 0..1 : N |
| M11 | Database Design | Đổi version và commit |
| M12 | Database Design | Sửa câu "only component" |
| M13 | UI Design | Đổi version |
| M14 | UI Design | Thêm 3 trạng thái của 0.5.1 và ghi chú thư mục con |
| M15 | UI Design | "ML rank_v6 (experimental)" |
| M16 | UI Design | "ISSUES" |
| M17 | UI Design | "TIER 2 · CHURN ONLY / ML ONLY" |
| M18 | Test Plan | Đổi version và commit; thêm gitRoot vào FE01/FE15 |
| M19 | Test Plan | Clean-machine hiện có 18 check; 17/17 là kết quả của 0.4.1 |
| M20 | Test Case | "VALIDATED ON HOLDOUT v5" |
| M21 | Test Case | Bỏ "READY" |
| M22 | Test Case | Bỏ hoặc đánh dấu TC sign-out |
| M23 | Test Case | Đổi 17/17 thành 18 check |
| M24 | Test Case | Thống nhất mã tài liệu, version và ngày |
| M25 | Code Standard | Đổi mốc so sánh sang `4774d7e`; nhắc `gitRoot.ts` |
| M26 | Code Standard | Sửa câu về thư mục `components/` |
| M27 | Meeting Minutes | Sửa các tài liệu hoặc phiên bản được nhắc tới cho đúng thời điểm (hoặc ghi "bổ sung sau") |
| M28 | Proposal, Test Case, Code Standard, Sprint Backlog | Thống nhất bảng vai trò với Jira và Reflection (J6), hoặc ghi rõ vai trò chính thức khác với việc được giao trên Jira |
| M29 | Architecture v4_1 | "TypeScript 5.4" → extension 5.4.5, dashboard ^5.6.3 |
| M30 | Architecture v4_1 | Thêm lỗi `MODEL_PARAMS_CHANGED` làm service không khởi động được |
| M31 | Architecture v4_1 | Bảng 5 dẫn User Stories v2.2 |
| M32 | Architecture v4_1 | Giữ một file, đặt tên theo quy ước `C1SE.74_ArchitectureDesign_GIRA_v4.1.docx`; v4.0 đã lỗi thời |
| M33 | Architecture v4_1, Fig 3 | Mũi tên publish đi từ Scan job |
| M34 | Architecture v4_1, Fig 3 | Route `/api/v1/github/repositories` |
| M35 | Architecture v4_1, Fig 3 | Bỏ status ở hộp Leaked-secret |
| M36 | Architecture v4_1, Fig 6 | Thêm cạnh "extension starts service" |
| M37 | Architecture v4_1 Fig 1, Proposal Fig 3 | Thêm PyPI (cài package lần đầu) |
| M38 | Jira (J4) | Thêm issue cho Code Health, review tiers/rank_v6, nhãn/v5, GitHub URL, CI, Bandit/secret, Git root 0.5.1, hoặc ghi chú trong tài liệu rằng các phần này không theo dõi trên Jira |
| M39 | Sprint Backlog ↔ Jira (J5) | Thống nhất số giờ S4/S5/S6 (99/125/117 h so với 162/146/138 h) |
| M40 | Jira (J7) | Bỏ dòng "Chưa xác minh" trong các issue đã Done, hoặc xác minh rồi ghi bằng chứng |

### 4.3. File cần bổ sung để kiểm chứng các mục [UNVERIFIED]

| # | Mục chưa kiểm chứng | File cần bạn cung cấp |
|---|---|---|
| U1 | Proposal Bảng 4 (LRO 0.496/0.494/0.485-0.500), v5 0.597 và 1,471 file, v6 "CI includes 0", 74.7%, rủi ro "10 of 20" và "73 of 87" | `holdout_v5_result.json`, `holdout_v6_result.json`, kết quả leave-repository-out (ngoài repo) |
| U2 | Số repo của v7 (12 hay 25) | `holdout_v7_result.json` |
| U3 | Test Plan: "GitHub Actions run #12 on d3c34a8 green" | Link hoặc log của Actions run #12 (máy này không có `gh`) |
| U4 | 37 TC Fail với mã BUG_* | Log, ảnh chụp hoặc issue cho từng BUG |
| U5 | BUG_S4_A_02 "<5 product files" | Bằng chứng chạy thật (code chỉ có ngưỡng dưới 3 file) |
| U6 | Sprint Backlog PB12 / PB14 (xuất dữ liệu 20 repo, review sheet) | Các script nghiên cứu offline |
| U7 | Meeting Minutes: nội dung thảo luận | Biên bản gốc |
| U8 | 13 TC Pending (manual trên VS Code Desktop) | Ảnh chụp sau khi chạy tay |
| U9 | Thời điểm làm việc thật của Sprint 1–3 (Jira nhập lại ngày 01–02/11) (J8) | Ảnh chụp board, biên bản hoặc commit theo task tại thời điểm đó |

**Đề xuất thứ tự sửa:**

1. ~~**Bạn quyết định C19–C21 trước:**~~ (đã quyết định 05/12/2026: lịch theo Jira; nhiệm vụ, mã PB, trạng thái theo Sprint Backlog / Product Backlog v1.1) lịch sprint và bộ mã PB theo Jira hay theo tài liệu. Hầu hết tài liệu phụ thuộc quyết định này.
2. Bộ Test Case và Test Plan: C8–C18, vì đây là bằng chứng nghiệm thu.
3. Các hình kiến trúc: C1–C4, C7.
4. Version và commit trong Proposal và Project Plan: C5–C6.
5. Các lỗi MINOR.

Chờ bạn xác nhận rồi mới sửa.
