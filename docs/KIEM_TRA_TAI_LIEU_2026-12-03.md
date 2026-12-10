# Kiểm tra tài liệu Capstone GIRA, lần 2, ngày 03/12/2026

Phạm vi: 19 file `.docx`/`.xlsx` trong `D:\CAPSTONE\Document`, bản lưu đến 11:04 ngày 03/12/2026.

Cách kiểm tra: trích chữ từng file ra rồi đối chiếu với ba nguồn:

1. **Proposal v1.3**, là tài liệu gốc (FR-01..FR-10, NFR-01..NFR-06).
2. **Code** trên `main` = `d3c34a8` (release 0.5.0).
3. Các tài liệu với nhau.

Báo cáo này nối tiếp `docs/KIEM_TRA_TAI_LIEU_2026-12-02.md`. Mục 9 ghi rõ lỗi nào của lần trước đã sửa, lỗi nào còn.

Mức độ:

- 🔴 **Nặng**: sai so với sản phẩm, số liệu mâu thuẫn, hoặc kết quả không có bằng chứng. Dễ bị hỏi khi bảo vệ.
- 🟠 **Vừa**: lệch phiên bản, ngày, vai trò hoặc tham chiếu.
- 🟡 **Nhẹ**: chữ, định dạng, tên file.

Chưa kiểm tra: hình ảnh và sơ đồ trong Word, số trang ở mục lục, định dạng trình bày.

---

## 0. Tóm tắt

| # | Tài liệu | So với 02/12 | Tình trạng | Lỗi chính còn lại |
|---|---|---|---|---|
| 1 | Proposal v1.3 | không đổi nội dung | 🟢 | Dòng revision 1.3 ghi ngày 30/11 nhưng nhắc `d3c34a8` (02/12); thừa dấu cách |
| 2 | Project Plan v1.2 | không đổi | 🟢 | Khớp Proposal |
| 3 | Sprint Backlog v1.0 | không đổi | 🟠 | Ô C9 còn ghi "release 0.4.1"; tổng giờ 1.071 h khác Product Backlog 966 h |
| 4 | Product Backlog v1.1 | không đổi | 🟢 | Cột Sprint của PB31/PB32 ghi "0.5.0" (ghi chú) |
| 5 | User Stories v2.1 | không đổi | 🟡 | Mục 1.2.2 còn ghi release 0.4.1 |
| 6 | Database Design v1.3 | không đổi | 🟢 | Khớp `backend/storage.py` |
| 7 | UI Design v1.3 | **đã sửa nhiều** | 🟡 | Còn 3 chỗ "v0.4.0", 1 chỗ `risk_score`; mô tả nguồn cảnh báo "GIRA" chưa đúng |
| 8 | Test Plan v3.1 | **đã sửa nhiều** | 🔴 | Vẫn dùng con số 206 TC / 185 Pass / 21 Fail; FE16, FE17 không có test case |
| 9 | Test Case (FINAL, Print, Sprint 1–6) | sửa tên phiên bản | 🔴 | Vẫn test Treemap, Random Forest, Risk Classification; không có test bảo mật 0.5.0; kết quả không có file bằng chứng |
| 10 | Code Standard v1.1 | **chưa sửa** | 🔴 | Nội dung vẫn là v1.0 ngày 25/11: vai trò đảo, FR-01..17, PB01..27, ghi chú "AI assistance" |
| 11 | Architecture v3.3 | **mới, sửa nhiều** | 🟡 | OI-03, OI-11, OI-19 đã lỗi thời; còn một ghi chú tiếng Việt chưa xoá |
| 12 | Architecture v3.2 (1) | bản cũ | 🟠 | Trùng với v3.3 trong cùng thư mục; nên bỏ ra |
| 13 | Meeting Minutes | không đổi | 🔴 Thiếu | Thư mục `11.MEETING MINUTES` trống |
| 14 | Reflection | không đổi | 🔴 Thiếu | Thư mục `12.REFLECTION` trống |

**Nên sửa trước:**

1. **Test Case và Test Plan**: con số 206 / 185 / 21 vẫn mâu thuẫn với Proposal (144 test tự động pass, 18 test thủ công chưa chạy). Các test case còn kiểm tra tính năng không có trong sản phẩm, và chưa có test nào cho Bandit hay leaked secrets.
2. **Code Standard**: nội dung chưa cập nhật từ 25/11.
3. **Meeting Minutes và Reflection**: vẫn trống.

---

## 1. Lỗi chung, lặp ở nhiều file

| Lỗi | File bị | Đúng là |
|---|---|---|
| 🔴 Vai trò bị đảo: Nhật "Backend", Dương "Frontend", Tú "QA" | Code Standard (Table 4); Test Case Sprint 1 xlsx (Overview C16–C19); Test Case Sprint 3–6 xlsx ("QA Lead: Nguyễn Văn Anh Tú") | Proposal Table 1: **Nhật = QA and DevOps**, **Dương = Backend and Git Data**, **Tú = Frontend and Integration**. Test Plan và Test Case FINAL đã ghi Nhật là QA Lead, nên các file xlsx đang mâu thuẫn với file Word |
| 🟠 Viết GIRA thành "Git-based Code Risk Analysis" | Code Standard (Table 1, mục 1.1) | *GIRA: Git History-Based Defect Prediction with VS Code Integration* |
| 🟠 Ngày sprint sai | Test Case Sprint 1 xlsx (05/10–25/10), Sprint 2 xlsx (26/10–16/11), Sprint 3–6 xlsx (kết thúc 15/12/2026) | Proposal Table 10 / Project Plan: Sprint 1 là 03/09–07/10, Sprint 2 là 08/10–04/11, …, kết thúc **05/12/2026** |
| 🟠 Đường dẫn máy cá nhân `D:\CAP1 CHính\gira-code` | Test Case Sprint 5 và Sprint 6 xlsx (3 chỗ) | Đổi thành "thư mục repository GIRA" |
| 🟠 Phiên bản cũ "v0.4.0" / "gira-0.4.0.vsix" | Test Case FINAL (19 chỗ), Sprint 3–6 xlsx (22 chỗ), UI Design (3 chỗ) | Bản đang nộp là **0.5.0**, file `gira-0.5.0-code-warnings.vsix`, ID `gira-c1se74.gira-git-analysis` |
| 🟠 Python "3.10+" hoặc "3.11+" | Test Case FINAL (6 chỗ), Sprint 2, 3, 6 xlsx | Code: `MIN_PYTHON = [3, 12]` (`extension/src/backendLauncher.ts:10`) |
| 🟠 Mã yêu cầu không có trong Proposal v1.3: FR-14, FR-15, FR-17, FR-18, NFR-07, NFR-08 | Test Case FINAL, Sprint 1, 2, 5 xlsx; Test Plan (NFR-07 ở mục Out of Scope) | Proposal v1.3 chỉ có FR-01..FR-10, NFR-01..NFR-06 |
| 🟡 Hai file Word đang mở hoặc bị khoá: `~$SE.74_CodeStandard_GIRA_v1.1.docx` (03/12 11:04) và `~$SE.74_UserStories_GIRA_v2.1.docx` (01/12, đã cũ) | `10.CODE STANDARD`, `5.USER STORY` | Đóng Word; xoá file `~$` cũ trước khi nộp |

---

## 2. Proposal v1.3, Project Plan v1.2, Database Design v1.3 🟢

Ba file này khớp code `d3c34a8` và khớp nhau:

- 966 h × 5 USD = 4.830 USD.
- Sprint 03/09 → 05/12.
- Test: pytest 239 passed / 2 skipped, extension 117/117.
- Mục bảo mật: Bandit 1.9.4 và kết quả chỉ giữ trong bộ nhớ.

Lỗi nhỏ còn lại:

| Mức | Chỗ | Lỗi | Sửa |
|---|---|---|---|
| 🟡 | Proposal, Revision History dòng 1.3 | Ghi ngày **30/11/2026** nhưng nói "Synced with release 0.5.0 (d3c34a8)", mà commit này merge lúc 22:57 ngày **02/12**. Có thừa dấu cách trong "Code Health ," | Đổi ngày thành 02/12/2026, hoặc tách thành dòng 1.3 (30/11) và dòng 1.4 (02/12); bỏ dấu cách thừa |
| 🟡 | Proposal mục 12.4 và Table 9; PB32; US 2.32 | Ghi "chỉ trả về kind, file, line, length". Code (`backend/secret_scan.py`, `masked()`) còn trả **4 ký tự đầu** với khoá của nhà cung cấp, ví dụ `sk-p…(51 chars)` | Thêm "and, for provider keys, the first 4 characters". UI Design và Test Plan đã ghi đúng |
| 🟡 | Project Plan mục 1.6.4 "Releases 0.3.0 to 0.4.1" | Đúng về lịch sử; release 0.5.0 nằm trong 1.7 | Không cần sửa |

---

## 3. Sprint Backlog v1.0, Product Backlog v1.1, User Stories v2.1

| Mức | Chỗ | Lỗi | Sửa |
|---|---|---|---|
| 🟠 | Sprint Backlog, sheet Main, ô C9 | Còn ghi "GIRA release 0.4.1", trong khi G9 đã nói về 0.5.0 | Đổi thành "GIRA release 0.5.0" |
| 🟠 | Sprint Backlog với Product Backlog | Sprint 1–6 cộng lại **1.071 h**; PB1–PB30 là **928 h**, cả backlog là **966 h**; Project Plan tính chi phí theo 966 h. Ngoài ra Sprint Backlog không có task nào cho PB31/PB32 (38 h) | Chọn một con số làm chuẩn. Hoặc thêm một dòng "Release 0.5.0" (38 h) vào Sprint Backlog và ghi chú vì sao giờ của task khác giờ ước lượng PB |
| 🟡 | Product Backlog, cột Sprint của PB31, PB32 | Ghi "0.5.0" thay vì số sprint | Giữ nguyên và thêm chú thích "sau Sprint 6", hoặc ghi "Release 0.5.0" |
| 🟡 | User Stories mục 1.2.2 (P129) | "local Python service (release 0.4.1)" | Đổi thành release 0.5.0 và thêm "advisory security checks" vào danh sách tính năng |
| 🟡 | User Stories, câu "Story: Developers want …, so that **I** can …" | Lẫn ngôi thứ ba với ngôi thứ nhất | Đổi "I" thành "they", hoặc giữ đúng như file mẫu nếu mẫu cũng viết vậy |

---

## 4. UI Design v1.3 🟡 (đã sửa phần lớn)

Đã sửa so với 02/12:

- Có đủ 7 tab, có Tab 7 Security và mục 2.10 Settings.
- Ngày dự án đúng (03/09 → 05/12).
- Tác giả là Tú.
- Ghi đúng "4-char provider prefix".

Đã đối chiếu với code và thấy khớp:

- 7 tab trong `frontend/src/ConnectedApp.tsx:232-238`.
- Danh sách commit cần gán nhãn: commit có từ khoá fix/bug và 20 commit ngẫu nhiên trong 360 ngày (`backend/ml/v5_params.json`: `label_lookback_days` 360, `random_sample` 20).
- Ba cài đặt `gira.security.*`.

Còn lại:

| Mức | Chỗ | Lỗi | Sửa |
|---|---|---|---|
| 🟠 | Phần mở đầu mục 2 | "aligned with GIRA v0.4.0 (main branch)" | Đổi thành "release 0.5.0 (main, d3c34a8)" |
| 🟠 | Mục 2.10, nguồn cảnh báo "GIRA" | Chỉ ghi "Code Health / complexity >= 15". Code có 4 loại cảnh báo: lỗi cú pháp, hàm quá phức tạp (ngưỡng 15), code không chạy tới được, test lồng nhau | Liệt kê đủ 4 loại, như Proposal FR-08 |
| 🟡 | 1 chỗ nhắc `risk_score` | Trường này đã bị xoá ở commit `789530a` | Bỏ, hoặc ghi rõ "đã bỏ" |
| 🟡 | Revision History | Có 1.0, 1.2, 1.3 nhưng thiếu 1.1; không có cột Author và Approval như mẫu C1SE.83 | Thêm dòng 1.1 hoặc đánh lại số; thêm 2 cột |
| 🟡 | Tên file `7. C1SE.74_GIRA_UserInterfaceDesign_v1.3.docx` | Có tiền tố "7. " và thứ tự tên khác các file khác (`C1SE.74_<Loại>_GIRA_v…`) | Đổi thành `C1SE.74_UserInterfaceDesign_GIRA_v1.3.docx` |
| 🟡 | Trang bìa | Dùng bố cục "CAPSTONE PROJECT / Group of members", khác mẫu C1SE.83 mà Proposal và Plan đang dùng | Nếu cần thống nhất thì đổi theo mẫu |

---

## 5. Test Plan v3.1 🔴

Đã sửa so với 02/12:

- Dùng FR-01..FR-10 và NFR-01..NFR-06.
- Lịch sprint khớp Project Plan.
- Có FE16 (Bandit) và FE17 (Leaked secrets).
- Ngưỡng CC là 15.
- Python 3.12+ và FastAPI 0.143.2, khớp `requirements.lock.txt`.
- Có Docker 17/17 và ghi đúng 18 test thủ công còn chờ.

Còn lại:

| Mức | Chỗ | Lỗi | Sửa |
|---|---|---|---|
| 🔴 | Mục I.1, III.3, V.1, V.2 | Vẫn ghi "206 test cases (185 Pass, 21 Fail)". Proposal v1.3 và Project Plan ghi **144 test tự động đều pass, 18 test thủ công chưa chạy**. Exit Criteria vừa đòi 100% pass, vừa chấp nhận 21 Fail | Chọn một bộ số. Nếu giữ 206 TC thì phải có bằng chứng chạy thật (xem mục 6) và cập nhật Proposal. Nếu không có bằng chứng thì dùng 144 + 18 |
| 🔴 | FE16, FE17 | Có trong danh sách tính năng cần test nhưng **Test Case không có test case nào** cho Bandit hoặc leaked secrets | Thêm module TC_SEC (gợi ý ở mục 6) |
| 🟠 | Mục II, System Testing | "6-tab GIRA Inspector", trong khi FE10 ghi "7-Tab" | Code có 7 tab, nên sửa thành 7 |
| 🟠 | Mục I.2, Out of Scope | Nhắc "NFR-07", trong khi Proposal chỉ có đến NFR-06 | Đổi thành NFR-02 |
| 🟠 | Mục V.1, Entry Criteria | Tham chiếu "Architecture Design v3.2" | Đổi thành v3.3 |
| 🟠 | Bảng IV, Test Schedule | Tổng giờ = 1.071 + 38 + 12 = **1.121 h**, khác Product Backlog / Project Plan (966 h) và Sprint Backlog (1.071 h) | Ghi chú rằng dòng 7 và 8 là giờ kiểm thử, hoặc thống nhất số giờ |
| 🟡 | Mục III.3 | "pytest 239 passed, 2 skipped in CI; 232–238 local". Con số "232–238 local" không có nguồn | Bỏ phần "local", hoặc ghi lần chạy cụ thể |
| 🟡 | Tên file `GIRA_TEST_PLAN.docx` | Không theo quy ước tên | `C1SE.74_TestPlan_GIRA_v3.1.docx` |
| 🟡 | Bảng 5, Vite/React | "5.4 / 18.3" khớp `frontend/package.json`, nhưng đây là thư viện của dashboard, không phải công cụ | Có thể giữ |

---

## 6. Test Case (FINAL, Print, Sprint 1–6 xlsx) 🔴

Đã sửa so với 02/12:

- Email mentor `Vovanthuan@dtu.edu.vn` khớp Proposal.
- Nhãn "Version 3.0 (GIRA v0.5.0)".
- Tổng số giữa Word và Excel khớp nhau: 52 + 46 + 34 + 28 + 24 + 22 = 206, Pass 185, Fail 21.

Còn lại:

| Mức | Chỗ | Lỗi | Sửa |
|---|---|---|---|
| 🔴 | Sprint 3, module 1–4: "Random Forest Classifier", "Risk Probability Scoring", "Hotspot Treemap View", "Risk Classification" (34 TC) | Sản phẩm **không có** Treemap, không có Random Forest chạy trong extension, không có phân loại rủi ro. Theo Proposal, Sprint 3 là chuẩn bị dataset và gán nhãn. Treemap còn 24 chỗ trong FINAL và 26 chỗ trong Sprint 3 xlsx | Viết lại Sprint 3 theo Proposal Table 10: dataset, SZZ, gán nhãn, kiểm tra nhãn. Bỏ các TC về Treemap/RF |
| 🔴 | Toàn bộ 206 TC | Mỗi kết quả ghi evidence dạng `TC_…png`, nhưng **không tìm thấy file ảnh nào** trong `D:\CAPSTONE`. Ngày chạy là 02/12, với gói `gira-0.4.0.vsix`, trước khi 0.5.0 được merge | Đính kèm thư mục bằng chứng, hoặc ghi rõ TC nào đã chạy thật. Không ghi Pass/Fail khi chưa chạy |
| 🔴 | Một số kết quả Fail mâu thuẫn với code hiện tại | **TC_S6_16** ghi extension báo `spawn python ENOENT`. Code 0.5.0 báo lỗi `PYTHON_NOT_FOUND` kèm hướng dẫn cài Python hoặc đặt `gira.pythonPath` (`backendLauncher.ts:58`). **TC_52** ghi clone bị treo không giới hạn. Code đặt `GITHUB_CLONE_TIMEOUT_SECONDS = 600` (`backend/github_import.py:16`) | Chạy lại trên 0.5.0 và ghi kết quả thật. Nếu vẫn lỗi (ví dụ chưa có nút Huỷ), mô tả đúng hành vi |
| 🔴 | Không có TC cho release 0.5.0 | Không có TC nào cho Bandit, leaked secrets, Tab 7 Security, cài đặt `gira.security.*`, hay đổi ID extension | Thêm module "Sprint 6 — 4. Security checks" (gợi ý bên dưới) |
| 🟠 | TC_S6_19 | Ghi Pass "đồng bộ 100% … bản 0.4.0", mâu thuẫn với chính các lỗi trong báo cáo này | Đổi thành Fail, hoặc chạy lại sau khi sửa |
| 🟠 | TC_S6_22 | Ghi Pass "nghiệm thu và ký duyệt với ThS. Võ Văn Thuận" ngày 02/12, nhưng chưa có biên bản họp hay chữ ký nào | Để Pending cho đến khi có xác nhận của mentor |
| 🟠 | Sprint 3–6 xlsx, sheet Overview | Lệch ô: "Start Date" chứa tên mentor; "Lead Institution" chứa ngày; "Project Mentor" chứa "6 Sprints (10 working days / sprint)"; End Date ghi 15/12/2026 | Copy lại khối Overview từ Sprint 1 rồi sửa ngày |
| 🟠 | Mỗi module có đúng 1 Fail (21/22 module), và không TC nào ở trạng thái "Fixed & Pass" | Kết quả trông như được phân bổ đều chứ không phải kết quả chạy thật; người chấm dễ hỏi | Ghi kết quả thật; lỗi nào đã sửa ở 0.4.1/0.5.0 thì chuyển sang "Fixed & Pass" |
| 🟡 | Mã TC trùng: TC_11 xuất hiện ở Sprint 2 module 1 và module 2; TC_12 ở module 3 và module 4 | Khó truy vết | Đánh mã theo dạng `TC_S2_xx` như Sprint 3–6 |
| 🟡 | Tên file `C1_TestCase_Sprint1_V1.0_.xlsx` | Thừa dấu "_" ở cuối; tiền tố "C1" khác "C1SE.74" | `C1SE.74_TestCase_Sprint1_GIRA_v1.0.xlsx` |

**Gợi ý module TC_SEC (dựa trên code 0.5.0):**

| Mã | Kiểm tra | Kết quả mong đợi |
|---|---|---|
| TC_SEC_01 | Gọi `GET /api/v1/scans/{id}/security` cho scan đã xong | Trả về `bandit-v1` và `secret-patterns-v1`; tóm tắt high/medium/low |
| TC_SEC_02 | Repo có file `.env` đã commit | Báo leaked secret loại committed .env, có file và dòng |
| TC_SEC_03 | Repo có khoá `sk-…` trong code | Chỉ hiện 4 ký tự đầu và độ dài, không bao giờ hiện cả khoá |
| TC_SEC_04 | Dòng có `# pragma: allowlist secret` | Không báo |
| TC_SEC_05 | `gira.security.enabled = false` | Không chạy kiểm tra, không có chẩn đoán "GIRA security" / "GIRA secrets" |
| TC_SEC_06 | `editorMinSeverity = high` | Problems panel chỉ còn cảnh báo high |
| TC_SEC_07 | `includeTestFiles = false` | Bỏ qua file test |
| TC_SEC_08 | Bandit chạy quá 180 s | Báo hết giờ, phần còn lại của báo cáo vẫn dùng được |
| TC_SEC_09 | Rescan cùng commit | Kết quả lấy từ cache, không ghi vào SQLite |
| TC_SEC_10 | Cài VSIX 0.5.0 đè bản 0.4.x | ID `gira-c1se74.gira-git-analysis`, không bị lỗi EPERM |

Đối chiếu sẵn trong test tự động: `backend/tests/test_secret_scan.py`, `test_security_scan.py`, `extension/test/security.test.cjs`. Mỗi TC có thể ghi test tự động tương ứng làm bằng chứng.

---

## 7. Code Standard v1.1 🔴 (chưa sửa)

Tên file là v1.1, nhưng bìa ghi **Version 1.0, 25/11/2026**. Bảng revision chỉ có dòng 1.0, dựa trên commit `ee7d0a9`.

| Mức | Chỗ | Lỗi | Sửa |
|---|---|---|---|
| 🔴 | Table 4, Document Approvals | Vai trò bị đảo (Nhật Backend, Dương Frontend, Tú QA) | Theo Proposal Table 1 |
| 🔴 | Mục 1.3 | "FR-01 to FR-17, NFR-01 to NFR-10 … Proposal v1.1"; "PB01 to PB27"; "Architecture Design v3.0" | FR-01..FR-10, NFR-01..NFR-06 (Proposal v1.3); PB1..PB32; Architecture v3.3 |
| 🟠 | Table 2 và Table 3 | "draft prepared with AI assistance; requires team review" | "GIRA Team (C1SE.74)", sau khi nhóm đọc lại |
| 🟠 | Table 1 | "GIRA (Git-based Code Risk Analysis)"; Project Web URL "N/A" | Tên đầy đủ theo Proposal; `https://github.com/KhanhPhung2005/gira-code` (public) |
| 🟠 | Không có quy tắc cho module bảo mật | Không nhắc `backend/secret_scan.py`, `backend/security_scan.py` hay luật "không bao giờ trả giá trị secret" | Thêm vào mục 2.1.6 Security and Safe Execution Rules |
| 🟠 | Table 9, Branch Naming | Thiếu `release/<version>`, nhánh đang dùng thật (`release/0.4.1`, `release/0.5.0`) | Thêm dòng `release/<x.y.z>` |
| 🟠 | Mục 3.2, Commit types | Chỉ liệt kê feat, fix, docs, ci, chore, merge. Lịch sử còn có `build`, `test`, `refactor` và dấu `!` cho thay đổi phá vỡ | Thêm các type này |
| 🟠 | Bảng 12, Open Issues | OI-11 (Python 3.15 hay 3.12) đã giải quyết: `MIN_PYTHON = [3, 12]`. OI-13 (radon) đã giải quyết: Project Plan v1.2 mới không còn radon. OI-01 tham chiếu PB01..PB27 | Đóng OI-11, OI-13; sửa OI-01 |
| 🟡 | Table 5, Technology Stack | Thiếu Bandit 1.9.4 (`requirements.lock.txt:4`); Python ghi "3.15 (CI)" mà không ghi 3.12+ cho máy người dùng | Thêm Bandit, thêm Python 3.12+ |
| 🟡 | OI-04 `.editorconfig` | Vẫn đúng: file này đang chứa nội dung README | Giữ OI-04 hoặc sửa file trong repo |

---

## 8. Architecture Design v3.3 🟡 (đã sửa nhiều)

Đã sửa so với 02/12:

- Dùng FR-01..FR-10 và NFR-01..NFR-06.
- Vai trò đúng (Nhật QA và DevOps).
- Repo public; Python 3.12+.
- Có Bandit và secret check trong module view và deployment view.
- Gói `gira-<version>-code-warnings.vsix`; ID `gira-c1se74.gira-git-analysis`.
- Bỏ `risk_score` (ADR-07 superseded).
- Ghi develop (`6405935`) thiếu 0.5.0, khớp Git.

Còn lại:

| Mức | Chỗ | Lỗi | Sửa |
|---|---|---|---|
| 🟠 | OI-19 | Ghi "Product Backlog v1.1 (PB1 to PB30, 928 h) … bộ tài liệu mới chưa được cung cấp". Bộ tài liệu mới đã có trong `D:\CAPSTONE\Document`: PB31, PB32, 966 h; Proposal đã có FR-08 bảo mật | Kiểm lại Table 5, 7, 8, 55 với bộ mới rồi đóng OI-19. Xoá câu "[Cần xác nhận theo tài liệu/code mới nhất]" (tiếng Việt, còn sót) |
| 🟠 | OI-03 | Ghi "advisory security checks không có mã yêu cầu". Proposal v1.3 hiện xếp vào **FR-08**, và có PB31, PB32, US 2.31, 2.32 | Đóng phần bảo mật; chỉ giữ pilot scorer (AC-06) |
| 🟠 | OI-11 | "928 h × 5 USD = 4,640 USD" | **966 h × 5 USD = 4.830 USD** (Project Plan hiện tại) |
| 🟡 | OI-17 | "Proposal v1.3 describes releases 0.4.0 and 0.4.1 … 0.5.0 is newer" | Proposal hiện đã mô tả 0.5.0 |
| 🟡 | Table 2, Filename | Ghi `C1SE.74_ArchitectureDesign_GIRA_v3.3.docx`, nhưng file thật là `…v3.3_1.docx` | Đổi tên file |
| 🟡 | Mục 1.2, tài liệu tham khảo số 2 | Mẫu "C1SE.83_ArchitectureDesign_EduQuiz_v4.0.docx" | Có thể giữ (ghi là template), hoặc bỏ khỏi bản nộp |
| 🟠 | File `C1SE.74_ArchitectureDesign_GIRA_v3.2 (1).docx` | Bản cũ còn nằm cùng thư mục: dùng FR-01..17, ghi repo private, có 5 chỗ "AI assistance" | Chuyển ra thư mục lưu trữ để không nộp nhầm |

---

## 9. Đối chiếu với báo cáo 02/12

| Lỗi trong báo cáo 02/12 | Trạng thái 03/12 |
|---|---|
| UI Design thiếu tab Security, sai ngày, sai tác giả | ✅ Đã sửa (còn 3 chỗ v0.4.0) |
| Test Plan sai lịch sprint, mã FR/NFR, Python, CC ≥ 10 | ✅ Đã sửa |
| Test Plan / Test Case: 206 / 185 / 21 mâu thuẫn với 144 + 18 | ❌ Còn |
| Test Case test tính năng không có (Treemap, RF, Risk Category) | ❌ Còn |
| Test Case không có test bảo mật 0.5.0 | ❌ Còn (Test Plan đã thêm FE16, FE17, nhưng không có TC) |
| Email mentor sai | ✅ Đã sửa |
| Ngày dự án sai trong Test Case | ⚠️ Word đã sửa; xlsx Sprint 1–6 còn sai |
| Đường dẫn `D:\CAP1 CHính` | ⚠️ Word đã sửa; còn 3 chỗ trong Sprint 5, 6 xlsx |
| Architecture dùng FR-01..17, Python 3.10+, private | ✅ Đã sửa ở v3.3 (v3.2 vẫn còn trong thư mục) |
| Vai trò đảo trong Architecture | ✅ Đã sửa |
| Vai trò đảo trong Code Standard | ❌ Còn; thêm lỗi tương tự trong Test Case xlsx |
| Code Standard: FR cũ, AI note, GIRA sai, thiếu module bảo mật | ❌ Còn |
| Sprint Backlog không có 0.5.0; C9 còn 0.4.1 | ❌ Còn |
| User Stories 1.2.2 còn 0.4.1 | ❌ Còn |
| Ngày revision Proposal 1.3 (30/11) | ❌ Còn |
| Mô tả secret thiếu "4 ký tự đầu" (Proposal, PB32, US 2.32) | ❌ Còn |
| Meeting Minutes, Reflection trống | ❌ Còn |
| Git: develop thiếu 0.5.0 | ❌ Còn: `origin/develop` = `6405935`, `origin/main` = `d3c34a8` |
| Tag `v0.4.1` chỉ có ở máy, trỏ `aa3e630` | ❌ Còn; chưa có tag `v0.5.0` |

---

## 10. Tài liệu còn thiếu 🔴

| Tài liệu | Tình trạng | Cần có |
|---|---|---|
| Meeting Minutes (`11.MEETING MINUTES`) | Trống | Biên bản các buổi họp nhóm và họp với mentor, theo mẫu khoá học: ngày, người dự, nội dung, quyết định, việc cần làm. **Chỉ ghi những buổi họp có thật**; không tự dựng nội dung |
| Reflection (`12.REFLECTION`) | Trống | Mỗi thành viên hoặc cả nhóm tự viết: đã làm gì, khó khăn, bài học. Phải do nhóm viết |
| Bằng chứng kiểm thử | Không có | Thư mục ảnh hoặc log cho các TC đã chạy; log CI; log Docker 17/17 |
| Kết quả 18 test thủ công | Chưa chạy | Chạy VSIX 0.5.0 trên VS Code desktop ở máy sạch, rồi ghi kết quả thật |
| Xác nhận của mentor về FR-07 (Architecture OI-18) | Chưa có | Ghi vào Meeting Minutes khi có |

---

## 11. Thứ tự sửa đề nghị

1. **Test Case và Test Plan**: thống nhất con số kiểm thử; bỏ hoặc viết lại Sprint 3; thêm TC_SEC; chạy lại TC_S6_16 và TC_52 trên 0.5.0; đính kèm bằng chứng.
2. **Code Standard**: cập nhật lên v1.1 thật (vai trò, FR, PB, module bảo mật, release branch, commit types, Open Issues).
3. **Test Case xlsx Sprint 1–6**: sửa sheet Overview (lệch ô, ngày, vai trò, đường dẫn).
4. **Architecture v3.3**: đóng OI-03, OI-11, OI-19; xoá ghi chú tiếng Việt; chuyển v3.2 ra lưu trữ.
5. **Các lỗi nhỏ**: Sprint Backlog C9; US 1.2.2; ngày revision Proposal; câu về 4 ký tự đầu của secret; 3 chỗ v0.4.0 trong UI Design.
6. **Meeting Minutes và Reflection**: nhóm tự viết từ thông tin có thật.
7. **Git** (cần nhóm đồng ý): merge `main` vào `develop`; tạo tag `v0.5.0` trên `d3c34a8`.
