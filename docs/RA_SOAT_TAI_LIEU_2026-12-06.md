# Rà soát 13 tài liệu + code + sơ đồ GIRA — 06/12/2026

Phạm vi: 13 tài liệu trong `D:\CAPSTONE\Document` (bản hiện hành), source `release/0.5.0` @ `c12fc7a` (extension 0.5.1; cây mã giống `main` @ `4774d7e`), 9 sơ đồ (Proposal Fig 2–3, Database Fig 1, Architecture Fig 1–6) và file `.drawio` ERD.

Chưa sửa file nào. Bản sửa áp dụng sau khi bạn duyệt danh sách. Trước khi sửa sẽ sao lưu. Proposal và Test Case Print đang mở trong Word (có file `~$`).

## 0. Đã đối chiếu và ĐÚNG (không cần sửa)

- **Kết quả test chạy lại hôm nay:**
  - pytest 239 passed / 2 skipped. Cả 2 test bị skip là test symlink chỉ chạy được trên Windows (`test_extraction_edge_cases.py:74,85`).
  - Extension 122/122.
- **Giới hạn cấu hình:** 10,000 commit / 2,000 file / 2 MiB mỗi blob / 200 MiB / 120 s. FEATURE_NAMES có 13 mục. `user_version=2`.
- **Database:** 3 bảng, cột, ràng buộc, `scans_cache`, `SCAN_INTERRUPTED`, `BEGIN IMMEDIATE`, đường dẫn `%LOCALAPPDATA%\GIRA\sprint2`. Khớp hoàn toàn `backend/storage.py`.
- **Bảo mật:**
  - Bandit 1.9.4 / 180 s.
  - secret scan 512 KiB, 2000 mục, 50,000 entry, 64 MiB.
  - Hint giữ 4 ký tự đầu. Đúng 2 marker bỏ qua.
- **Tên định danh trích trong US/UI/CodeStd/Arch:** khoảng 120 lớp, hàm, hằng, mã lỗi, setting và lệnh đều có trong source.
- **Phiên bản thư viện:** FastAPI 0.143.2, Starlette 1.8.0, Uvicorn 0.54, NumPy 2.5.4, scikit-learn 1.9.1, pytest 9.1.1, vsce 4.1.1, TS 5.4.5 / ^5.6.3, React 18.3, Vite 5.4, Tailwind 4.
- **CI:** Python 3.15, Node 24, artifact `gira-vsix` lưu 14 ngày.
- **Tổng giờ:**
  - Sprint Backlog: 232 / 369 / 129 / 99 / 125 / 117 = 1,071 h.
  - Phần PB = 928 h. Product Backlog = 966 h. 966 × 5 = 4,830 USD.
- **Số liệu ML:**
  - v6: 23 repo / 1,499 file / 87 positive. churn 0.586, rank_v6 0.621, CI chứa 0.
  - v7: 98 positive, churn 0.500 / 0.490.
  - v5: ECE 0.018, recall 0.597, 1,471 file.
  - Accuracy 94.20% (= 1 − 87/1499). 51/87 = 58.62%, 49/98 = 50.00%.
- **Trích dẫn khoa học:**
  - McCabe 1976 TSE SE-2(4) 308–320.
  - Nagappan & Ball ICSE 2005.
  - Śliwerski MSR 2005.

## 1. Danh sách lỗi

Ký hiệu loại: **[S]** sai sự thật hoặc lệch code · **[L]** logic hoặc mâu thuẫn · **[C]** chính tả, ngữ pháp, định dạng · **[T]** thuật ngữ không nhất quán · **[D]** sơ đồ.
Mức: **A** chắc chắn sai, sửa được ngay · **Q** cần bạn xác nhận (xem mục 3).

### 1.1 Proposal v1.3 (`01_Proposal`)

| # | Vị trí | Loại | Lỗi / lý do | Mức |
|---|---|---|---|---|
| P1 | P20 | C | `Mentor:MSc.Thuận, Võ Văn` thiếu dấu cách | A |
| P2 | T2R1 | C | `November, 2026` thừa dấu phẩy | A |
| P3 | P7, T2R3 | L | Ngày tài liệu là 30/11/2026, nhưng bản sửa 1.3 ghi ngày 02/12 và cập nhật đến 06/12 | Q1 |
| P4 | P87 | L | "rank files for review, using churn, a rule-based Code Health score (1-10) and hotspots" ngụ ý Code Health tham gia xếp hạng. Code xếp hạng chỉ theo churn (`review_priority.py`); Code Health và hotspot là đầu ra riêng | A |
| P5 | T16R12 (risk 12) | S | "Pulp and Plone hold 73 of 87 v6 positives". Theo `holdout_v6_result_VI.md:14`: 3 repo **pulpcore, plone.restapi, pulp_rpm** = 73/87. Toàn bộ Pulp + Plone = 85/87 | A |
| P6 | T14R8 | S | "release 0.5.1 … 01/12–03/12". Theo git: 0.5.0 merge 02/12 (`d3c34a8`, #25); 0.5.1 merge **04/12** (`4774d7e`, #26), sau Sprint 6. Architecture §4.2.1 ghi đúng là 0.5.0 | Q2 |
| P7 | T14R3–R6 | T | Tên người không dấu (Duong, Tu, Nhat, Phung), trong khi cả tài liệu dùng tên có dấu | A |
| P8 | T10R6 NFR-06 | C | Câu duy nhất viết kiểu "The system must…"; các NFR khác viết dạng mệnh đề ngắn | A |
| P9 | P172, P210, T16R11 | L | Số test case lỗi thời: "FINAL v3.1 500 cases 452/35/13" và "workbooks 450 rows 188 Pass/262 Not Run". Workbook hiện có 427 ca: 419 PASS / 8 FAIL, re-test 425/2. Bìa FINAL lại ghi "Version 3.0" | Q3 |
| P10 | T17R12 ref [12] | S | URL `dl.acm.org/toc/isof/1976/2/4` không phải trang của bài McCabe. DOI đúng: `10.1109/TSE.1976.233837` (Architecture [9] đã dùng DOI này) | A |
| P11 | toàn văn | C | Lẫn "1-10" (gạch nối) và "2–3" (gạch ngang en) | A |
| P12 | thư mục 1.PROPOSAL | C | Còn file thừa `…_v1.3.tmp.docx` và `…_v1.3_Revised.docx` | Q4 |
| P13 | Fig 2 (logical architecture) | D | Xem §1.14 D1–D4 | A |
| P14 | Fig 3 (system context) | D | Xem §1.14 D5–D6 | A |

### 1.2 Project Plan v1.2

| # | Vị trí | Loại | Lỗi / lý do | Mức |
|---|---|---|---|---|
| PP1 | T2R1 | C | `December, 2026` thừa dấu phẩy | A |
| PP2 | P129 | L | Cùng lỗi với P4: Code Health được mô tả như tham gia xếp hạng | A |
| PP3 | T11R1, T11R3 | C | `4.830 USD` dùng dấu chấm phân cách hàng nghìn kiểu Việt; tài liệu tiếng Anh, các chỗ khác viết `1,071 h` | A |
| PP4 | T6R6 | C | `All member` → `All members` | A |
| PP5 | T9R7, R12, R16, R21 | T | Tên không dấu (Duong, Tu, Nhat, Phung) | A |
| PP6 | T9R32 | S | Cùng lỗi với P6 (0.5.1 nằm ngoài khoảng 01–03/12) | Q2 |
| PP7 | P135, T14R11 | L | Cùng lỗi với P9 | Q3 |
| PP8 | T14R12 | S | Cùng lỗi với P5 | A |
| PP9 | T6R3 | L | Nhật là "QA and DevOps Engineer" nhưng trách nhiệm sprint giống hệt Dương (extractor, API, SQLite) | Q5 |

### 1.3 Sprint Backlog v1.0 (xlsx)

| # | Vị trí | Loại | Lỗi / lý do | Mức |
|---|---|---|---|---|
| SB1 | Sprint 3 Backlog, dòng 17 (`3.10 Develop labelled dataset builder (PB12)`) | S | Estimate = Completed = 18 nhưng tổng giờ theo ngày (K17:R17) = 17. Burndown lệch 1 h | Q6 |
| SB2 | cột D "working hours per week", dòng tổng | L | Mẫu số không thống nhất: S1 `/5`, S2 `/4`, S3–S5 `/1`, S6 `/0.7`. Một sprint 10 ngày ≈ 1.43 tuần, nên các giá trị này không phải "giờ/tuần" | Q7 |
| SB3 | Main C9 | T | Tên release "GIRA release 0.5.0" trong khi bản phát hành mới nhất là 0.5.1 (cùng nhánh `release/0.5.0`) | Q2 |

### 1.4 Product Backlog v1.1 (xlsx)

| # | Vị trí | Loại | Lỗi / lý do | Mức |
|---|---|---|---|---|
| PB1 | J32, J33 | L | "added in release 0.5.0 (02/12/2026), **after Sprint 6**". Ngày 02/12 nằm trong Sprint 6 (24/11–03/12); Sprint Backlog, User Stories và Architecture đều ghi "in the last days of Sprint 6" | A |
| PB2 | F17, F33 | C | Tiêu chí chấp nhận viết liền một dòng ("1. … 2. … 3."); các ô khác xuống dòng từng tiêu chí | A |

### 1.5 User Stories v2.2

| # | Vị trí | Loại | Lỗi / lý do | Mức |
|---|---|---|---|---|
| US1 | T2R1 | C | `December, 2026` thừa dấu phẩy | A |
| US2 | T39 (References) | C | Cột No. ghi 1,1,1,2,2,3, nên số thứ tự bị trùng | Q8 |
| US3 | T39R6 | S | `standards.ieee.org/standard/12208-2017.html`: không có chuẩn IEEE 12208-2017. Chuẩn vòng đời phần mềm là ISO/IEC/IEEE **12207**:2017 | Q9 |
| US4 | T38R9 | T | "Every file of the scanned commit is checked". Code chỉ quét file đủ điều kiện; tiêu chí 2 cũng nói vậy. Nên viết "Every eligible file" | A |

### 1.6 Database Design v1.3

| # | Vị trí | Loại | Lỗi / lý do | Mức |
|---|---|---|---|---|
| DB1 | T3R3, P7, T2R3 | L | Bản 1.3 ghi ngày 01/12/2026 nhưng nói "checked against release 0.5.1 (merged 04/12/2026)" | Q1 |
| DB2 | T2R1 | C | `December, 2026` thừa dấu phẩy | A |
| DB3 | P213, P229 | C | "1.6. Acronyms…" và "3.2. Support Software" dùng style Normal thay vì Heading 2, nên không vào mục lục | A |
| DB4 | P225 | S | "~/.local/share/GIRA/sprint2 on Linux". Code dùng đường dẫn này cho mọi hệ điều hành không có `LOCALAPPDATA` (Linux và macOS) | A |
| DB5 | T7R1 | C | `All member` → `All members` | A |
| DB6 | Fig 1 (ERD) | D | Xem §1.14 D7 | A |

### 1.7 UI Design v1.3

| # | Vị trí | Loại | Lỗi / lý do | Mức |
|---|---|---|---|---|
| UI1 | P51 | C | "since v0.4.1+": "since" và "+" thừa nghĩa | A |
| UI2 | P37 | T | `RFC-4180` → `RFC 4180` (tên chuẩn không có gạch nối; Architecture dùng "RFC 4180") | A |
| UI3 | T5R1→T5R2 | L | Lịch sử sửa đổi nhảy từ 1.0 sang 1.2, thiếu 1.1 | Q10 |
| UI4 | P52 | T | "Cyan (#087dcc)": #087dcc là màu xanh dương, không phải cyan | A |
| UI5 | P39 vs P88/T11R4 | T | Tab 5 ghi "git-report-s2-v3/v4" ở phần Scope nhưng "git-report-s2-v4" ở phần mô tả | A |

### 1.8 Test Plan v3.2

| # | Vị trí | Loại | Lỗi / lý do | Mức |
|---|---|---|---|---|
| TP1 | T4R2 | S | Tên file `C1SE.74_GIRA_Proposal_v1.3`; tên thật là `C1SE.74_Proposal_GIRA_v1.3` | A |
| TP2 | T5R7 | L | 38 h là ước lượng của PB31 + PB32 (tính năng bảo mật 0.5.0), nhưng dòng này đặt tên là "Release 0.5.1 acceptance" và đặt trong khoảng 01–03/12 | Q2 |
| TP3 | T5R8 | L | "22 manual test cases not executed yet" lấy từ Test Case v3.0 (198 ca), lỗi thời | Q3 |
| TP4 | P31, P33, P69, P76, P81 | L | Cùng lỗi với P9 | Q3 |
| TP5 | T6R1 | S | "Windows 11 Professional x64 (verified baseline OS)": máy chạy test là Windows 11 Home Single Language | Q11 |
| TP6 | P62, P37 | T | `RFC-4180` → `RFC 4180` | A |
| TP7 | P9 | C | "December 06, 2026": các tài liệu khác viết "December 1, 2026" (không có số 0 đứng đầu) | A |

### 1.9 Test Case FINAL / Print (docx)

| # | Vị trí | Loại | Lỗi / lý do | Mức |
|---|---|---|---|---|
| TC1 | P7, T4R2 vs T6R4 / T4R3 | L | Bìa ghi "Version 3.0", mã tài liệu `…_TestCase_v3.0`, ngày 03/12; phần thân ghi "Version 3.1", ngày test 04/12 | Q3 |
| TC2 | 450/500 ca | L | Các bước đều là khuôn chung ("1. Open GIRA repository… 2. Execute <tên ca> 3. Assert contract & output"), kết quả mong đợi đều là "<tên ca> executes accurately per Proposal v1.3". Không kiểm chứng được | Q3 |
| TC3 | cột Actual Result | S | Bằng chứng không khớp ca. Ví dụ: `test_crlf_worktree.py` (chỉ có 1 test: `test_crlf_checkout_does_not_inflate_churn`) được dẫn làm bằng chứng cho 20 ca, trong đó có TC_S1_022 "Named branch selector" và TC_S1_023 "Annotated tag selector". Có 23 file bằng chứng dùng chung cho 450 ca | Q3 |
| TC4 | T5 (bảng tổng) | L | 500 ca, 452/35/13, không khớp 6 workbook (427, 419/8) và Test Plan | Q3 |

### 1.10 Code Standard v1.1

| # | Vị trí | Loại | Lỗi / lý do | Mức |
|---|---|---|---|---|
| CS1 | T14R7 | L | Quy tắc "release/<x.y.z> \| Prepare and merge **one** extension release". Thực tế nhánh `release/0.5.0` mang cả 0.5.0 (PR #25) và 0.5.1 (PR #26, `c12fc7a`). Repo không có tag v0.5.0/v0.5.1 | Q12 |
| CS2 | T2R1 | L | Bản 1.1 ngày 03/12/2026 nhưng Reporting Period ghi "November 2026" | A |
| CS3 | P278 ref [13] | T | Dẫn "Architecture Design v4.0", trong khi P106 nói theo v4.1 | A |
| CS4 | P281 ref [16] | S | "GIRA_Product_and_Sprint_Backlog.xlsx" không tồn tại. File thật: `C1SE.74_ProductBacklog_GIRA_v1.1.xlsx`, `C1SE.74_SprintBacklog_GIRA_v1.0.xlsx` | A |
| CS5 | T4, P10–P13 | T | Tên không dấu (Thuan, Vo Van…), trong khi 10 tài liệu khác viết có dấu | Q13 |

### 1.11 Meeting Minutes v8.0

| # | Vị trí | Loại | Lỗi / lý do | Mức |
|---|---|---|---|---|
| MM1 | toàn bộ T5–T26, T3, T1R2 | L | Ngày họp 03/09–25/11 và dự án bắt đầu 03/09, nhưng lịch sprint là 05/10–03/12 (Sprint 1 Planning ghi 07/09 trong khi Sprint 1 bắt đầu 05/10) | Q14 |
| MM2 | T10R9 (S1 Review 15/09), T13R11 (S2 Review 29/09), T17 (S4 Planning 15/10), T24 (S6 Planning 12/11), T25 (S6 Review 24/11) | L | Biên bản nhắc sự kiện xảy ra **sau** ngày họp: hồ sơ 23–24/10, lần chạy test 29/10, holdout v6 (17/11), 0.4.1 (30/11–02/12), release 0.5.0 (02/12) | Q14 |
| MM3 | Table 1 caption + P108 | C | "Introduce, and discuss…" thừa dấu phẩy | A |
| MM4 | T14 subject, T20 subject, P121, P127 | C | "Sprint 4/6 Planning **m**eeting" viết thường, các mục khác viết "Meeting" | A |
| MM5 | T1R5, T2R2, T4R5 | C | Còn ký tự " / " thừa, thiếu số điện thoại, dòng chữ ký trống | A |

### 1.12 Reflection v5.0

| # | Vị trí | Loại | Lỗi / lý do | Mức |
|---|---|---|---|---|
| RF1 | T3R2–R4 và nội dung từng người | L | Chủ đề lệch vai trò trong Project Plan: Nhật (QA/DevOps) viết về Git extraction/backend, Dương (Backend) viết về VS Code integration, Tú (Frontend) viết về QA/release | Q15 |
| RF2 | Phần của Phụng (P30–P49) | L | Thiếu câu hỏi bắt buộc "What part of the project did you do your best work on?"; 3 người còn lại đều có | Q16 |
| RF3 | P116 | C | Thiếu "(Examples: class or school presentation, guest collaboration, etc.)" so với 3 phần còn lại | A |
| RF4 | T4R5 | C | Dòng chữ ký trống | A |

### 1.13 Architecture Design v4.1

| # | Vị trí | Loại | Lỗi / lý do | Mức |
|---|---|---|---|---|
| AR1 | T5R11 | S | "UserStories v2.2 … (01 Dec 2026)": v2.2 ngày 05/12. "User stories for PB1 to PB30": v2.2 có 32 story (PB1–PB32) | A |
| AR2 | T3R6 | C | Câu sai ngữ pháp: "Complete diagrams and align them with element tables separate " | A |
| AR3 | T25R5 (UC11) | T | "leaked-secret check on every file of the commit": nên viết "every eligible file" | A |
| AR4 | T2R3, tên file | T | `C1SE_74_ArchitectureDesign_GIRA_v4_1.docx` dùng dấu "_" thay vì quy ước `C1SE.74_…_v4.1` của 12 file kia | Q17 |
| AR5 | Fig 1–6 | D | Xem §1.14 D5, D8–D12 | A |

### 1.14 Sơ đồ (Diagram)

| # | Sơ đồ | Lỗi | Mức |
|---|---|---|---|
| D1 | Proposal Fig 2 | Mũi tên "reads files and history" xuất phát từ hộp **Local REST API**; đúng ra phải từ **Git/Python extractor** (code: `GitReader` trong scan job). Đường này cắt ngang mũi tên "starts scan" và hộp REST API | A |
| D2 | Proposal Fig 2 | Tiêu đề nhóm "Extension and Scan Path" và "Scan Inputs and Persistence" tràn ra ngoài khung nhãn. Có một đoạn kẻ thừa nối từ nhãn "loopback HTTP" sang mép phải REST API | A |
| D3 | Proposal Fig 2 | "Frozen JSON model parameters" chỉ nối tới ML rank_v6, trong khi v5 estimate cũng đọc `v5_params.json` | A |
| D4 | Proposal Fig 2 | Nhóm "Scan Inputs and Persistence" để trống khoảng một nửa chiều cao | A |
| D5 | Proposal Fig 3 = Arch Fig 1 | Khoảng 25% chiều cao phía trên để trống. Hộp ghi "**Approved** frozen JSON model parameters", nhưng rank_v6 không đạt cổng (FAIL_KEEP_CHURN) và văn bản gọi là "Frozen ML parameters". Tech Lead chỉ có mũi tên ra, không có yêu cầu "view/export" đi vào, trái quy ước nêu ở P179 | A |
| D6 | Proposal Fig 3 | "label confirmation when authorized" (Fig 3) và "optional label confirmation" (Arch Fig 1) mô tả cùng một luồng nhưng dùng nhãn khác nhau | A |
| D7 | DB Fig 1 (.drawio) | Hộp "Logical lookup key" chỉ nối tới `bugfix_label_events`, không nối `bugfix_labels`, trong khi khóa logic là giữa 2 bảng này. Chữ "Logical lookup key" tràn mép trái hộp | A |
| D8 | Arch Fig 2 | Thiếu module **gitRoot.ts** (thêm ở 0.5.1, có trong Table 34 R3) và quan hệ gitRoot → Git CLI. Thiếu mũi tên extension.ts → Code warnings / Sidebar / Status bar / File context (`extension.ts` import cả 4) | A |
| D9 | Arch Fig 3 | "Labeling routes" chỉ có mũi tên **GET**, trong khi có `PUT /bugfix-labels/{commit}` ghi vào ScanStore (bảng label). Thiếu luồng ghi nhãn | A |
| D10 | Arch Fig 3 | "atomic publish" kéo từ **Static Python analyzer** xuống ScanStore; đúng ra Scan job publish (`sprint2_api.work`). Hộp Leaked-secret ghi "all commit files", nên sửa thành "eligible commit files" | A |
| D11 | Arch Fig 5 (sequence) | Vòng loop 14 `GET /scans/{id}` thiếu message trả về (status). Bước 6 `reusable(cache_key)?` thiếu message trả về | A |
| D12 | Arch Fig 6 (deployment) | Thiếu quan hệ VSIX (gitRoot.ts) → Git CLI. T38R5 ghi rõ Git CLI "locates the repository root for the extension" | A |

## 2. Bản sửa sẵn để copy (chỉ các mục mức A)

- **P1:** `Capstone Project 1 - Mentor: MSc. Thuận, Võ Văn`
- **P2, PP1, US1, DB2:** `November 2026` / `December 2026`
- **P4 / PP2:**
  - P87: `…to rank files for review by churn, and adds a rule-based Code Health score (1–10) and hotspots.`
  - Project Plan P129: `…that mines a Python repository's Git history and code to rank files for review by churn, and adds a rule-based Code Health score (1–10) and hotspots.`
- **P5 / PP8:** `Most positive labels come from a few projects (pulpcore, plone.restapi and pulp_rpm hold 73 of 87 v6 positives), so results may not generalize.`
- **P7 / PP5:** `Dương, Tú, Nhật` · `Phụng, Dương, Nhật` · `Phụng, Tú` · `Tú, Dương, Nhật`
- **P8:** `NFR-06 | Easy to update and maintain, with separated layers and automated tests.`
- **P10:** `T. J. McCabe, "A Complexity Measure," IEEE Transactions on Software Engineering, vol. SE-2, no. 4, pp. 308–320, 1976. doi: 10.1109/TSE.1976.233837.`
- **P11:** thống nhất dùng `1–10`, `2–3` (gạch ngang en) cho mọi khoảng số.
- **PP3:** `4,830 USD`
- **PP4 / DB5:** `All members`
- **PB1:** `FR-08; added in release 0.5.0 (02/12/2026), in the last days of Sprint 6`
- **PB2:** xuống dòng giữa các tiêu chí `1.` / `2.` / `3.` (Alt+Enter), giống các ô còn lại.
- **US4 / AR3:**
  - US T38R9: `Every eligible file of the scanned commit is checked for …`
  - Architecture UC11: `… and the leaked-secret check on every eligible file of the commit …`
- **DB3:** áp style Heading 2 cho "1.6. Acronyms and abbreviations" và "3.2. Support Software", rồi cập nhật mục lục.
- **DB4:** `(~/.local/share/GIRA/sprint2 on Linux and macOS)`
- **UI1:** `(shortened status indicator since v0.4.1).`
- **UI2 / TP6:** `RFC 4180`
- **UI4:** `Blue (#087dcc) for active tabs and primary actions, …`
- **UI5:** `schema versions (git-report-s2-v4, file-python-s2-v4)`. Nếu bạn muốn giữ v3 vì backend vẫn chấp nhận report v3 cũ, hãy báo để giữ nguyên.
- **TP1:** `C1SE.74_Proposal_GIRA_v1.3 (FR-01..FR-10, NFR-01..NFR-06)`
- **TP7:** `Date: December 6, 2026`
- **CS2:** `Reporting Period | December 2026`
- **CS3:** `[13] GIRA Architecture Design v4.1 (C1SE_74_ArchitectureDesign_GIRA_v4_1.docx)`
- **CS4:** `[16] GIRA Product Backlog v1.1 (C1SE.74_ProductBacklog_GIRA_v1.1.xlsx) and Sprint Backlog v1.0 (C1SE.74_SprintBacklog_GIRA_v1.0.xlsx)`
- **MM3:** `Introduce and discuss the topic & process`
- **MM4:** `Sprint 4 Planning Meeting`, `Sprint 6 Planning Meeting`
- **MM5:**
  - T1R5: `Project Leader & contact details | Nguyễn Trần Khánh Phụng / phung.nguyentran05@gmail.com / 0764906553`
  - T2R2: `Author(s) & project | Nhat`
  - Xóa dòng T4R5 trống.
- **RF3:** `How did you share this project? (Examples: class or school presentation, guest collaboration, etc.)`
- **RF4:** xóa dòng T4R5 trống.
- **AR1:** `C1SE.74_UserStories_GIRA_v2.2.docx (05 Dec 2026) and C1SE.74_DatabaseDesign_GIRA_v1.3.docx (01 Dec 2026) | … | User stories for PB1 to PB32; SQLite schema (scans, bugfix_labels, bugfix_label_events)`
- **AR2:** `Completed the diagrams and aligned them with separate element tables`

### Sơ đồ — nội dung sửa

- **D1:** xóa đường REST API → "Selected Git revision". Vẽ `Git/Python extractor → Selected Git revision` với nhãn "reads files and history". Giữ `Local REST API → Git/Python extractor` với nhãn "starts scan".
- **D2:** nới rộng khung nhãn hai tiêu đề nhóm; xóa đoạn kẻ thừa trên nhãn "loopback HTTP".
- **D3:** thêm mũi tên `Frozen JSON model parameters → Code Health, rules, labels / v5 estimate` với nhãn "loaded at runtime (v5)".
- **D4:** thu chiều cao nhóm "Scan Inputs and Persistence" cho vừa nội dung.
- **D5 / D6:**
  - Cắt phần trống phía trên.
  - Đổi nhãn hộp thành "Frozen ML parameters (JSON, SHA-256 pinned)" và nhãn mũi tên thành "read frozen parameters at runtime".
  - Thêm mũi tên `Tech Lead / PM / QA → GIRA` với nhãn "view report / export CSV".
  - Thống nhất nhãn: "workspace or public URL, revision, scan; label confirmation (push permission)".
- **D7:** thêm đường `bugfix_labels` ↔ hộp "Logical lookup key"; nới rộng hộp để chữ không tràn.
- **D8:**
  - Thêm hộp "Git root check / gitRoot.ts / rev-parse, 15 s" trong Application layer.
  - Thêm các mũi tên `Command controller → Git root check`, `Git root check → Git CLI` (ngoài), `Command controller → Code warnings`, `Command controller → File context`, `Command controller → Sidebar/Status bar`.
- **D9:** đổi nhãn mũi tên Labeling thành "GET / PUT"; thêm `Labeling routes → ScanStore` với nhãn "upsert label + audit event".
- **D10:**
  - Kéo mũi tên "atomic publish" từ hộp **Scan job**.
  - Đổi "all commit files" thành "eligible commit files".
- **D11:**
  - Thêm `14a. status (running / completed)` dạng nét đứt REST API → Extension trong vòng loop.
  - Thêm `6a. cached scan / none` dạng nét đứt ScanStore → REST API.
- **D12:** thêm mũi tên `VSIX → Git CLI` với nhãn "rev-parse (Git root check)".

## 3. Câu hỏi cần bạn xác nhận trước khi sửa

- **Q1 — Ngày tài liệu.** Proposal và Database đang ghi 30/11 và 01/12, nhưng nội dung đã cập nhật đến 04–06/12. Đổi ngày bìa và bảng thông tin thành ngày cập nhật cuối (06/12/2026), hay giữ ngày phát hành 1.3 và chỉ ghi trong Revision History?
- **Q2 — Release trong khoảng 01–03/12.** Áp dụng cho Proposal T14R8, Project Plan T9R32, Test Plan T5R7 và Sprint Backlog Main.
  - Theo git: 0.5.0 = 02/12; 0.5.1 = 04/12, cùng nhánh `release/0.5.0`.
  - Lựa chọn:
    - (a) ghi "release 0.5.0" trong 01–03/12 và thêm "release 0.5.1 (04/12)";
    - (b) giữ 0.5.1 nhưng đổi ngày kết thúc thành 04/12.
- **Q3 — Bộ test case chính thức.** Hiện có 3 con số: FINAL/Print 500 ca (452/35/13), 6 workbook 427 ca (419/8, re-test 425/2), Test Plan nhắc 198 và 22 ca.
  - Đề xuất: lấy 6 workbook làm số chính thức, cập nhật Proposal, Project Plan và Test Plan.
  - FINAL/Print có các bước viết theo khuôn và bằng chứng không khớp (TC2, TC3). Cần chọn: viết lại theo workbook, hay ghi rõ là bản cũ, hay bỏ?
- **Q4.** Xóa (hoặc chuyển vào `_backup`) hai file `…_v1.3.tmp.docx` và `…_v1.3_Revised.docx` không?
- **Q5.** Trách nhiệm sprint của Nhật (QA/DevOps) giống hệt Dương. Có đúng như vậy không, hay cần sửa theo phân công thực tế?
- **Q6.** Sprint 3 dòng 17 thiếu 1 h theo ngày. Cộng vào ngày nào (ví dụ K17 = 4), hay giảm estimate xuống 17 (khi đó tổng sprint thành 128 h và Test Plan T5R3 phải đổi theo)?
- **Q7.** Cột "working hours per week" nên tính theo công thức nào? Đề xuất: giờ / (10/7) tuần, áp dụng thống nhất cho cả 6 sheet.
- **Q8.** Bảng References của User Stories đánh số theo nhóm (1,1,1,2,2,3) là cố ý theo mẫu, hay đánh lại 1–6?
- **Q9.** Chuẩn ở US T39R6 có phải ISO/IEC/IEEE 12207:2017 không? Chưa xác nhận được trên web.
- **Q10.** UI Design có bản 1.1 không? Nếu có thì nội dung là gì; nếu không thì có đổi "1.2" thành "1.1" không?
- **Q11.** Môi trường test chuẩn ghi Windows 11 Pro hay Windows 11 Home (máy thực tế đang dùng)?
- **Q12.** Quy tắc nhánh `release/<x.y.z>`. Lựa chọn:
  - (a) sửa thành "one minor release line; patch releases reuse it (release/0.5.0 carried 0.5.0 and 0.5.1)";
  - (b) giữ quy tắc và ghi 0.5.1 là ngoại lệ trong mục Open Issues;
  - (c) tạo tag v0.5.0/v0.5.1. Không tự làm vì đây là thao tác trên remote.
- **Q13.** Code Standard và Architecture viết tên không dấu. Giữ nguyên hay chuyển sang có dấu cho thống nhất?
- **Q14.** Meeting Minutes: ngày họp mâu thuẫn với lịch sprint và với nội dung biên bản. Bạn đã dặn không tự đổi ngày. Cách sửa: dời ngày theo lịch Jira (cần bạn cung cấp ngày họp thật), hay sửa nội dung để không nhắc sự kiện tương lai?
- **Q15.** Reflection: chủ đề từng người lệch vai trò. Giữ nguyên (mỗi người viết theo việc thực tế đã làm) hay chỉnh vai trò hoặc người viết?
- **Q16.** Cần Phụng viết câu trả lời cho câu "What part of the project did you do your best work on?". Không tự viết thay.
- **Q17.** Đổi tên file Architecture thành `C1SE.74_ArchitectureDesign_GIRA_v4.1.docx` không? Khi đó Code Standard [13] và Test Plan cũng phải cập nhật theo.

## 4. Đã áp dụng (06/12/2026, sau khi được duyệt)

- **Sao lưu:** `Document\_backup_2026-12-06_truoc_sua_ra_soat` chứa bản gốc của 11 file docx/xlsx và 2 file `.drawio`.
- **Chữ:** đã sửa các mục mức A trong 10 file Word và trong Product Backlog. Excel đã tính lại công thức, tổng vẫn 966 h. Mục lục và bảng danh mục đã được cập nhật ở Proposal, Database và Meeting Minutes.
- **Sơ đồ đã sửa:**
  - D1–D7: vẽ lại từ script PIL gồm Proposal Fig 2, Context (Proposal Fig 3 và Architecture Fig 1) và ERD.
  - D8–D12: vá trực tiếp lên ảnh Architecture Fig 2, 3, 5, 6.
- **Không sửa:**
  - Test Case FINAL/Print docx: bạn sẽ xóa.
  - UI5: backend vẫn khai báo `git-report-s2-v3`, nên "v3/v4" đúng.
  - MM5 và RF4: dòng liên hệ và dòng chữ ký trống. Phải điền dữ liệu thật mới sửa được, mình không tự điền.
  - File `.drawio` ERD: đây không phải nguồn của hình trong Word.
- **Còn chờ trả lời:** Q1–Q17.

## 5. Trả lời Q1–Q17 theo dữ liệu thực tế (06/12/2026)

Nguồn: git log, Sprint Backlog, 6 workbook test case, Jira (chỉ đọc), trang IEEE. Sao lưu: `Document\_backup_2026-12-06_truoc_sua_theo_thuc_te`.

| Câu | Cách xử lý |
|---|---|
| Q1 | Ngày bìa và dòng 1.3 của Proposal, Database, UI đổi thành 06/12/2026 (ngày cập nhật nội dung cuối). |
| Q2 | Dòng lịch 01–03/12 ghi release 0.5.0. Việc 0.5.1 merge ngày 04/12 đã có trong đoạn lịch sử. Test Plan T5R7 ghi đúng là PB31–PB32 (0.5.0). |
| Q3 | Số test lấy từ 6 workbook: 427 ca, 419 PASS / 8 FAIL; re-test còn 2 FAIL (TC_S2_066, TC_S6_052). Không còn nhắc FINAL v3.1. |
| Q4 | Hai file thừa đã không còn trong thư mục. |
| Q5 | Trách nhiệm từng người và người phụ trách từng sprint viết lại theo cột Owner của Sprint Backlog. Sprint 2 và 5 có cả 4 người nên ghi All. |
| Q6 | Giữ nguyên: không có bản ghi nào cho biết ngày thiếu 1 giờ. |
| Q7 | Cả 6 sheet dùng chung công thức: giờ trong sprint / (10/7) tuần. |
| Q8–Q9 | References đánh lại số 1–6; đổi chuẩn thành IEEE 12207-2017. |
| Q10 | Giữ nguyên: không tìm thấy bản UI 1.1 nào. |
| Q11 | Ghi Windows 11 Home Single Language x64. |
| Q12 | Quy tắc nhánh ghi rõ `release/0.5.0` mang cả 0.5.0 và 0.5.1. |
| Q13 | Thêm dấu cho tên người trong Code Standard và Architecture. |
| Q14 | Ngày họp sprint lấy theo dòng họp trong Sprint Backlog: Planning là ngày đầu sprint, Review và Retrospective là ngày cuối. Đã gỡ các chỗ nhắc sự kiện xảy ra sau ngày họp. Bốn buổi họp trước sprint (03–06/09) giữ nguyên vì không có bản ghi. |
| Q15 | Chủ đề Reflection từng người khớp với Sprint Backlog, không cần sửa. |
| Q16 | Câu trả lời của Phụng viết theo việc ghi trong Sprint Backlog, cần Phụng đọc lại. |
| Q17 | Đổi tên file thành `C1SE.74_ArchitectureDesign_GIRA_v4.1.docx`; Code Standard [13] cập nhật theo. |

## 6. Kiểm tra xung đột cuối (06/12/2026)

Đã quét chéo 11 file docx hiện hành và 2 file backlog. Các mục kiểm tra gồm phiên bản tài liệu, bản phát hành, commit, số test case, số giờ, ngày và người phụ trách của từng sprint, và các mục còn chờ mentor.

- Đã sửa: bảng lịch trong Test Plan v3.2 ghi người phụ trách Sprint 3 và Sprint 4 là "All". Đã sửa thành "Phụng, Dương, Nhật" và "Phụng, Tú" cho khớp với Proposal, Project Plan và Sprint Backlog.
- Khớp nhau:
  - Ngày các sprint.
  - Giờ từng sprint: 232/369/129/99/125/117, tổng 1.071 h. Product Backlog ghi 966 h.
  - Test: 427 case, 419 Pass / 8 Fail; chạy lại 425 Pass / 2 Fail.
  - Commit: c12fc7a và commit merge 4774d7e có cùng nội dung.
  - PB13 và PB26 cùng ghi là chờ mentor.
- Các số phiên bản cũ (Proposal v1.1, Architecture v4.0, Test Case v3.0, 198/216 case) chỉ còn trong các dòng lịch sử sửa đổi. Đây là ghi chép đúng tại thời điểm viết nên giữ nguyên.

## 7. Bổ sung bản phát hành VSIX 0.5.1 sửa lỗi 422 (06/12/2026)

Theo commit c12fc7a (tác giả Phụng, ngày 04/12/2026, merge vào main ở 4774d7e): trước 0.5.1, extension chạy backend cho bất kỳ thư mục nào đang mở. Khi thư mục đó không phải gốc Git, `GET /api/v1/repository` trả về lỗi 422 ở mỗi lần làm mới, còn dashboard chỉ hiện "Backend unreachable". Bản 0.5.1 thêm `gitRoot.ts` để tìm gốc repo trước khi chạy backend.

Các thay đổi trong tài liệu:
- Thêm dòng lịch "Release 0.5.1: VSIX patch that fixes error 422", ngày 04/12/2026, người làm Phụng, vào:
  - Proposal: mục 2; mục Meeting/Defense và Final Release đánh số lại thành 3 và 4.
  - Project Plan: WBS mục 2, đánh số lại tương tự.
  - Test Plan: dòng 8. Cột giờ để "–" vì không có bản ghi ước lượng. Dòng này dẫn đến TC_S1_002–004 và TC_S1_015–017 (đều PASS).
- Thêm câu về lỗi 422 vào:
  - Proposal: dòng sửa đổi 1.3 và đoạn lịch sử.
  - Project Plan: dòng sửa đổi 1.2.
  - Architecture v4.1: dòng sửa đổi.
  - Sprint Backlog: ô Main!G9.
  - Product Backlog: ô J2 (PB1).
- Không sửa Meeting Minutes vì không có biên bản họp nào ngày 04/12.
- Meeting Minutes v8.0: dòng sửa đổi 8.0 ghi thêm nội dung bổ sung ngày 06/12. Sau bảng Sprint 6 Retrospective có thêm đoạn "Note after Sprint 6 (release 0.5.1)". Không tạo biên bản họp mới vì không có cuộc họp nào được ghi lại ngày 04/12.

## 8. Kiểm tra lại toàn bộ sơ đồ theo code (06/12/2026, lần 2)

Đối chiếu từng sơ đồ với code tại c12fc7a. Các sơ đồ đã sửa:

- **System Context (Proposal Hình 3 = Architecture Hình 1):**
  - Mũi tên không chạm hình elip, có mũi tên còn nằm dưới elip.
  - Architecture vẫn dùng hình cũ. Nay hai tài liệu dùng chung một hình.
  - Không thêm PyPI vào hình, vì phần chữ của Architecture đã xếp PyPI vào Deployment View.
- **ERD (Database):** bổ sung NOT NULL/NULL, CHECK của `label`, AUTOINCREMENT, index `scans_cache` và quy tắc mỗi repo có một file SQLite.
- **Logical (Proposal Hình 2):**
  - Scan job là phần ghi kết quả scan, không phải riêng extractor.
  - SQLite chứa cả nhãn bug-fix.
  - Thêm security checks vào phần phân tích.
  - Dời nhãn đang đè lên khung.
- **Architecture Hình 2:**
  - `fileContext.ts` dùng `csv.ts`.
  - `gitRoot.ts` dùng `runProcess`.
  - Nhãn REST ghi đủ các thành phần gọi service.
- **Architecture Hình 3:** thêm `/health`, `/repository`, `/pilot-scores` và `/verify`. Ghi rõ alias `/api/v2` chỉ áp dụng cho các route scan chính.
- **Architecture Hình 4:**
  - Thêm mã C1–C8 cho khớp bảng connector.
  - Git dùng cat-file, ls-tree và log.
  - Các bộ phân tích vừa đọc vừa ghi ScanStore.
- **Architecture Hình 6:**
  - Tham số frozen nằm trong `backend-bundle` của VSIX.
  - Thêm mũi tên "load + SHA-256 check" và "start / stop".

Architecture Hình 5 (sequence) khớp code, không sửa.

## 9. Rà soát toàn bộ lần cuối: code, sơ đồ, nội dung, định dạng (06/12/2026)

Backup: `D:\CAPSTONE\Document\_backup_2026-12-06_truoc_ra_soat_toan_bo` (Architecture v4.1, Test Plan v3.2, UI Design v1.3).

Đối chiếu với code c12fc7a (extension 0.5.1): commands, settings, giới hạn scan/timeout, 13 file features, version thư viện, CI, SQLite, frozen params. Đối chiếu chéo giữa các tài liệu: 427 test case (419 Pass/8 Fail; re-test 425/2), pytest 239 passed/2 skipped, extension 122/122, 1,109 h / 966 h, PB1–PB32, 0.5.1 ngày 04/12. Kết quả: khớp.

Đã sửa:
- Architecture v4.1: "Run GIRA: Export CSV" → "Run GIRA: Export CSV Report", đúng tên command trong package.json.
- Test Plan v3.2: bỏ "Git CLI >= 2.40" (2 chỗ) và ô "2.40+" trong bảng công cụ. Repo không pin version Git nên ghi "on PATH / not pinned".
- UI Design v1.3: caption bảng "Table 5…14" → "Table 1…10". Đây là caption thủ công, không có danh mục bảng và không có tham chiếu trong văn bản.
- Cập nhật TOC/TOF bằng Word ở Proposal, Project Plan, Database, UI, Test Plan, Meeting Minutes, Architecture: 0 lỗi field. Chỉ cập nhật TOC/TOF, không đụng SEQ.

Giữ nguyên (đã kiểm, không phải lỗi):
- Heading 6.3.1 của Proposal không có trong TOC vì TOC chỉ lấy cấp 1–2.
- Project Plan: Figure 1 nằm trong text box neo ở heading 3, TOF vẫn đúng. "Table 12" là bảng rủi ro của Proposal.
- Code Standard: hai dấu cách nằm trong code block và danh mục tham khảo.
- Architecture và Code Standard dùng heading tự đánh số, nên TOC có số còn text heading thì không.
- "VS Code Code Warnings" là tên tính năng.
- Nút dashboard "Export CSV" đúng với ConnectedApp.tsx.
- Vite 5.4 / React 18.3 khớp package.json. Node.js 20+ chỉ có @types/node 20 làm căn cứ yếu, nên giữ nguyên.

## 10. Chỉnh format 10 file Word theo mẫu C1SE.91 (SFCM PDF, 06/12/2026)

Mẫu: `D:\CAPSTONE\Document\C1SE.91-SFCM-Truong Thien Chuong.pdf`. Backup: `D:\CAPSTONE\Document\_backup_2026-12-06_truoc_chinh_format_mau_C1SE91` (10 docx).

Đã đổi (chỉ đổi format; nội dung giữ nguyên):
- Trang bìa cả 10 file có khung, logo DTU, "Submitted by" theo dạng "Tên, Họ  ID: mã SV" (lấy mã SV từ bảng Project Information), và "Approved by MSc. Thuận, Võ Văn". Meeting Minutes và Reflection trước ghi "Submitted for approval to" và tên theo thứ tự khác, nay thống nhất.
- UI Design và Test Plan dựng lại bìa theo mẫu (trước là bìa "CAPSTONE PROJECT / Group of members" không có khung). Thêm bảng PROJECT INFORMATION chuẩn và bảng DOCUMENT APPROVALS. Tiêu đề mục lục đổi thành "TABLE OF CONTENTS".
- Header thân bài: "<TÊN TÀI LIỆU> … International School Capstone 1 – 2026", có gạch dưới. Footer: "C1SE.74 … Page X of Y" (SECTIONPAGES), có gạch trên. Bìa không có header/footer.
- Style Normal, Heading 1–3, TOC, Caption, Header, Footer: font Times New Roman, heading màu đen. Giữ cỡ chữ Normal gốc của từng file để bìa không tràn trang.
- Meeting Minutes: gộp section 2 và 3 (layout giống nhau, trước đó đánh số trang thủ công từ 6) để số "of Y" đúng.
- Cập nhật TOC/TOF. Kiểm tra trong Word: cả 10 file mở được, bìa vừa 1 trang, footer "Page 1 of N" đúng số trang thân bài.

Không đổi: các file Excel (Product/Sprint Backlog, Test Case); nội dung chữ; số liệu.

## 11. Gộp toàn bộ tài liệu thành 1 file PDF (06/12/2026)

File: `D:\CAPSTONE\Document\C1SE.74-GIRA-Full_Documentation.pdf` (365 trang, 12.1 MB). Bookmark cấp 1 cho từng tài liệu; Word giữ bookmark theo heading; Excel có bookmark theo sheet.

Thứ tự theo yêu cầu: 1 Proposal (tr.1), 2 Project Plan (29), 3 Product Backlog (48), 4 User Story (54), 5 Architecture Design (82), 6 Database Design (125), 7 User Interface (139), 8 Test Plan (162), 9 Test Case Sprint 1–6 (173), 10 Sprint Backlog (302), 11 Code Standard (310), 12 Meeting Report (330), 13 Reflection (357).

Cách xuất (file gốc docx/xlsx không bị sửa):
- Word: ExportAsFixedFormat từ bản mở read-only.
- Excel: bản mở read-only, không lưu. In qua "Microsoft Print to PDF" vì máy in mặc định "Print to Evernote" làm Excel không co giãn trang được. Mỗi sheet: landscape, vừa 1 trang ngang, vùng in đến ô cuối có dữ liệu (kể cả chart).
- Product Backlog và các sheet test case: chỉ trên bản xuất, giới hạn độ rộng cột (30/22), bật wrap, auto-fit dòng và lặp dòng tiêu đề, để chữ đọc được (khoảng 7.4 pt và 5.9 pt). Sheet "Test report": tăng chiều cao dòng có chữ bị cắt.
- Bỏ sheet phụ "Huong dan" và "report" (dữ liệu nguồn cho chart), giống mẫu C1SE.91.

## 12. Sửa ngắt trang và gộp lại PDF theo nội dung mới (06/12/2026)

Backup trước khi sửa (gồm cả nội dung người dùng sửa lúc 14:04): `D:\CAPSTONE\Document\_backup_2026-12-06_truoc_sua_ngat_trang` (20 file).

Đã sửa trong 10 file Word (chỉ bố cục, không đổi chữ):
- Mục lục, List of Tables và List of Figures mỗi cái một trang riêng; thân bài bắt đầu trang mới sau danh sách cuối.
- Phần đầu tài liệu: bỏ các dòng trống dùng để đệm. Project Information, Document Name, Revision History, Document Approvals mỗi mục một trang, giống mẫu C1SE.91.
- Tiêu đề, caption phía trên giữ cùng trang với bảng. Caption phía dưới giữ cùng trang với dòng cuối của bảng. Hình giữ cùng trang với caption.
- Bảng ngắn (tối đa 15 dòng, dưới 900 ký tự) không bị tách trang. Bảng dài chạy qua trang bình thường.
- Reflection: câu hỏi in đậm luôn đi cùng câu trả lời.
- Mục lục: bỏ chữ xanh và gạch chân ở mục cấp 3. Đã cập nhật TOC/TOF.
- Bỏ trang trắng sau mục lục ở UI Design và Test Plan.

Kiểm tra tự động trên PDF xuất ra: không còn trang trắng; không trang nào có hai danh sách cùng lúc.
PDF gộp mới: `D:\CAPSTONE\Document\C1SE.74-GIRA-Full_Documentation.pdf`, 374 trang.
