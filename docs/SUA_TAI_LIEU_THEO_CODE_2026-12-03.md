# Sửa tài liệu Capstone theo source code, ngày 03/12/2026

## Phạm vi và nguồn đối chiếu

Phạm vi là 13 loại tài liệu trong `D:\CAPSTONE\Document`, bản nhóm lưu lúc 21:10 ngày 03/12/2026.

Bản gốc trước khi sửa nằm ở `D:\CAPSTONE\Document\_backup_2026-12-03_truoc_khi_sua\`. Mình đã so mã băm: không file nào bị đổi giữa lúc sao lưu và lúc ghi đè.

Nguồn đối chiếu:

- **Code**: commit `233a293`. Cây mã của commit này giống hệt `main` = `d3c34a8` (release 0.5.0); đã kiểm bằng `git rev-parse <commit>^{tree}`.
- **Test chạy thật ngày 03/12/2026**, trên máy nhóm (Windows):
  - `pytest backend/tests`: **239 passed, 2 skipped**. Hai test symlink bị bỏ qua trên Windows; khi chạy bản sao không có marker thì **2 passed**.
  - `npm --prefix extension test`: **117/117 pass**.
  - `tsc --noEmit` của frontend: không lỗi. `build:extension`: thành công.
  - Đóng gói VSIX: thành công. Gói có `name = gira-git-analysis`, `publisher = gira-c1se74`, `version = 0.5.0`, gồm 112 file, khoảng 257 KB.
- **GitHub Actions run #12** trên `d3c34a8` (02/12/2026): cả 3 job đều xanh (Backend pytest, Dashboard + extension, VSIX package).
- **Docker clean-machine**: 17/17 với VSIX 0.4.1, ngày 01/12/2026 (`docs/CLEAN_MACHINE_TEST_VI.md`).
- **Số liệu ML**: `GIRA_WORKLOG.md` ngày 17/11/2026, phần leave-repo-out của rank_v6: recall@20% 0,529 có khoảng tin cậy so với churn, precision@20% 0,183, F1@20% 0,272, AP 0,456, AUC 0,803. Precision của holdout v6/v7 lấy từ `docs/ML_DO_CHINH_XAC_HOLDOUT_V6_V7.md`.
- **Vai trò thành viên**: Proposal v1.3 Table 1, khớp với lịch sử Git:
  - Dương chủ yếu sửa `backend/` và `extension/`.
  - Tú sửa `frontend/`.

---

## 1. Test Case: làm lại theo test có thật (thay đổi lớn nhất)

### Vấn đề

Bộ đang nằm trong thư mục có 206 case: 185 Pass, 21 Fail, cộng thêm 10 case bảo mật.

- Nhiều case kiểm tra **tính năng không có trong code**: Halstead metrics, Treemap/Heatmap, phân loại Risk Category, điểm rủi ro liên tục 0.0–1.0, hoạt ảnh pipeline 7 bước.
- Gần như mọi module có đúng 1 Fail.
- Không có file bằng chứng nào cho các kết quả Pass/Fail.

Ngày 29/11 nhóm đã có bộ 162 case dựa trên test thật, hiện lưu trong `Tài Liệu.rar`. Theo `docs/HUONG_DAN_TAI_LIEU_THEO_MAU.md`, bộ 206 case khi đó đã bị bỏ vào Thùng rác, nhưng sau đó lại được đưa ngược vào thư mục.

### Đã làm

Mình dựng bộ **v3.0** từ bộ 162 case của ngày 29/11. Gồm 7 workbook:

- `C1SE.74_TestCase_Sprint1..6_GIRA_v3.0.xlsx`
- `C1SE.74_TestCase_Release0.5.0_GIRA_v3.0.xlsx`

Hai file Word `C1SE.74_GIRA_TestCase_FINAL.docx` và `_Print.docx` được dựng lại từ 7 workbook này.

Các thay đổi so với bộ 29/11:

- **Kiểm tên test**: cả 168 case trỏ vào một test cụ thể đều đã được kiểm là test đó **có thật** trong `backend/tests` hoặc `extension/test`. Không case nào trỏ vào test không tồn tại.
- **Mã yêu cầu**: đổi từ bộ mã của Proposal v1.2 (FR-01..20, NFR-01..10) sang Proposal v1.3 (FR-01..10, NFR-01..06). Ví dụ:
  - FR-04 cũ (13 chỉ số) → FR-03;
  - FR-19 cũ (nhãn và xác suất) → FR-10;
  - NFR-06 cũ (minh bạch) → NFR-04.
- **Xếp module vào sprint** theo cột *Sprint No* của Product Backlog v1.1. Ví dụ:
  - Code Health (PB26) nằm ở Sprint 6;
  - Bug-fix Labels (PB18) nằm ở Sprint 4.
- **Thêm 36 case mới**, mỗi case trỏ vào một test có thật hoặc một kết quả đã ghi lại:
  - Backend Auto-start: 11 case, từ `backend-launcher.test.cjs`.
  - Bandit: 13 case.
  - Leaked secrets: 8 case.
  - Packaging & Upgrade: 3 case.
  - Docker clean-machine: 1 case.
  - Ngoài 36 case mới, case cũ REL-6 (CI) giờ đã có kết quả nhờ run #12.
- **Kết quả**:
  - Case tự động ghi PASS kèm ngày 03/12/2026.
  - Case CI ghi PASS theo run #12.
  - Case Docker ghi PASS theo kết quả ngày 01/12.
  - **22 case thủ công trong VS Code Desktop để trống**, vì chưa ai chạy. Mình không tự điền kết quả.

| Giai đoạn | Số case | PASS | Chưa chạy (thủ công) |
|---|---|---|---|
| Sprint 1 | 19 | 19 | 0 |
| Sprint 2 | 42 | 37 | 5 |
| Sprint 3 | 4 | 4 | 0 |
| Sprint 4 | 34 | 30 | 4 |
| Sprint 5 | 36 | 30 | 6 |
| Sprint 6 | 39 | 36 | 3 |
| Release 0.5.0 | 24 | 20 | 4 |
| **Tổng** | **198** | **176** | **22** |

Không có case nào FAIL.

Các file `C1SE.74_TestCase_Sprint*_GIRA_v1.0.xlsx` đã được chuyển sang thư mục backup.

---

## 2. Proposal v1.3

| Chỗ | Trước | Sau | Căn cứ |
|---|---|---|---|
| Revision 1.3 | Ngày 30/11/2026 nhưng nhắc `d3c34a8`; thừa dấu cách trong "Code Health ," | 02/12/2026; bỏ dấu cách thừa | `d3c34a8` merge lúc 22:57 ngày 02/12 |
| 6.2, mục tiêu đo lường | "Precision, F1 and AUC are not produced … must not be presented" | Báo cáo recall@20% (chính, có khoảng tin cậy bootstrap so với churn), precision@20%, F1@20%, AP và AUC | Worklog 17/11 có đủ các số này. `evaluate_temporal.py` chỉ là script pilot trong repo |
| 12.5 | Có câu chỉ dẫn "Evaluation claims must identify…" | 13 feature; rank_v6 dùng churn, executable_loc (trong 13 feature) và commits_365d (tính từ lịch sử first-parent); thước đo | `backend/ml/rank_v6.json`, `ml_ranking.py:5` |
| 12.4 | "reports only the kind, file, line and length" | Thêm "và 4 ký tự đầu của key nhà cung cấp" | `secret_scan.py`, hàm `masked()` |
| 14 Deliverables | "Test evidence in this draft is unresolved … reconcile…" | CI run #12, kết quả chạy 03/12, Test Case v3.0 (198 / 176 / 22) | Mục "Phạm vi và nguồn đối chiếu" |

## 3. Project Plan v1.2

- Mục 1.3: thay câu "chưa thống nhất số test" bằng số liệu thật, giống mục 14 của Proposal.
- Revision 1.2: ghi thêm việc cập nhật ngày 03/12.

## 4. User Stories v2.1

- Mục 1.2.2: "release 0.4.1" → **0.5.0**; thêm security warnings (Bandit, leaked secrets) vào danh sách tính năng.
- Story 2.15: bỏ câu nói precision/F1/AUC "không được tạo". Ô tiêu chí bị lặp câu, nay gọn lại còn 3 tiêu chí đúng.
- Story 2.26: "mentor approval status is not evidenced…" → "**pending mentor approval**". Lý do: Architecture OI-18 vẫn đang mở.

## 5. Product Backlog v1.1 (xlsx)

- PB15, cột Acceptance: sửa giống story 2.15.
- PB26, cột Remarks: "FR-07; pending mentor approval".
- PB31 và PB32, cột Sprint No: "0.5.0" → "Release 0.5.0".
- Bật tự tính lại công thức khi mở file. Lần lưu trước bằng công cụ khác đã làm mất giá trị lưu sẵn của các ô công thức.

## 6. Sprint Backlog v1.0 (xlsx)

**Đã ghi** vào `3.SPRINT BACKLOG` (sửa trên bản nhóm lưu lúc 21:50; bản này chỉ khác bản backup ở chỗ Excel tính lại công thức, nội dung ô giống hệt). Bản sao:
`D:\CAPSTONE\outputs\C1SE.74_SprintBacklog_GIRA_v1.0_DA_SUA.xlsx`

Nội dung đã sửa:

- **F9**: "In Progress".
- **G9**: thay câu "Effort reconciliation required…" bằng phép tính đã kiểm:
  - Sprint Backlog 1.071 h = 928 h (các task design/code/test của PB1–PB30) + 143 h (planning, review, retro, tài liệu).
  - Product Backlog 966 h = 928 h + 38 h (PB31–PB32 của release 0.5.0).
- **Dòng 15 bảng Sprint Plan**: thêm "Release 0.5.0", 01/12–03/12, 38 h lấy theo ước lượng PB. Cột giờ thực tế để trống vì không có số ghi lại.

## 7. Database Design v1.3

- Revision 1.3: ghi rõ `d3c34a8` merge ngày 02/12/2026.
- Nội dung bảng và cột vẫn khớp `backend/storage.py`.

## 8. User Interface Design v1.3

Đối chiếu từng hình với ảnh chụp trong file và với `frontend/src/ConnectedApp.tsx`.

| Chỗ | Trước | Sau | Căn cứ |
|---|---|---|---|
| Table 9 (Figure 5) | commit aa3e6303947d, 53 file, LOC 431, 15 hàm, CC 87, churn 473, 5 commit, Code Health 4.0 | d3c34a85061f, 60 file, LOC 444, 23 hàm, CC 12, churn 572, 6 commit, Code Health 4.5 (`backend/sprint2_api.py`) | Ảnh Figure 5 (bản 0.5.0) |
| Table 11 | 0/16 commit | **0/17** | Ảnh Figure 7 |
| Status Header (Table 5, 6, 10) | Ghi header có "backend endpoint" | Header hiện "GIRA ✓ Connected"; địa chỉ backend chỉ là tooltip | `ConnectedApp.tsx:244-251` |
| Mục 1.2 Tab 6 và Table 11 | "GitHub OAuth push permission" | Đăng nhập GitHub trong VS Code; cần quyền push, maintain hoặc admin | `bugfix_labels.py:105` |
| Table 14 `includeTestFiles` | "editor and Tab 7" | Chỉ áp dụng cho editor và Problems; Tab 7 có checkbox riêng | `codeWarnings.ts:108,177`; `ConnectedApp.tsx:414` |

## 9. Test Plan v3.1

- Thay mọi con số 206/216/185/21 bằng số của Test Case v3.0 (198 / 176 / 0 / 22), cùng nguồn chạy.
- Bỏ các câu kiểu "verify the counts… / reconcile… / do not infer…". Exit criteria nay nêu: kết quả CI run #12, lần chạy 03/12, và yêu cầu chạy đủ 22 case thủ công.
- "Architecture v4.01" → **v4.0**.
- Thêm `/security` vào danh sách endpoint của Integration Testing.
- Sửa mã yêu cầu cho 4 tính năng:
  - FE03 (GitHub URL) → FR-01;
  - FE05 → FR-03, FR-08;
  - FE09 (tiến độ) → FR-01, NFR-05;
  - FE12 (xem source) → FR-09.

## 10. Code Standard v1.1

- Bỏ "Git-based Code Risk Analysis" (2 chỗ) và "draft prepared with AI assistance" (2 chỗ).
- Vai trò trong bảng Approvals: Nhật = QA and DevOps, Dương = Backend and Git Data, Tú = Frontend and Integration.
- Mục 1.3: bỏ câu cũ về README 3.12 và radon. Ghi rõ:
  - Python 3.15 dùng cho dev, CI, Dockerfile và ML offline;
  - máy người dùng cần 3.12+ (`MIN_PYTHON`).
- Table 5: thêm Bandit 1.9.4; thêm Python 3.12+ cho máy người dùng.
- Security rules: thêm quy tắc cho `security_scan.py` / `secret_scan.py` (không bao giờ trả giá trị secret).
- Commit types: thêm build, test, refactor và dấu `!`. Table 9: thêm nhánh `release/<x.y.z>`.
- Table 11: xoá dòng "VSIX package" bị lặp, giữ dòng khớp `ci.yml`.
- Đóng OI-11 (Python) và OI-13 (radon).
- Tham chiếu: Architecture v4.0; Proposal ngày 02/12.

## 11. Architecture Design v4.0

- Đổi tên file `…v4.01_ArchitectureDesign.docx` thành **`C1SE.74_ArchitectureDesign_GIRA_v4.0.docx`**, cho khớp trang bìa (Version 4.0) và Table 2.
- Table 5:
  - ngày Proposal → 02/12;
  - giải thích chênh lệch giờ (như mục 6);
  - "a later backlog with PB31 and PB32 was not supplied" → PB31 và PB32 có trong Product Backlog v1.1.
- Mục 7 (traceability): ghi kết quả CI run #12 và lần chạy 03/12.
- OI-12 → PARTLY RESOLVED, có bằng chứng; còn 22 case thủ công và lần thử máy sạch cho 0.5.0.
- OI-19 → RESOLVED.
- Đã kiểm thêm phần module, connector và deployment với code. Các con số đều khớp: kiểm tra `/health` mỗi 15 s, cache quyền GitHub 10 phút, timeout 10 s, poll 750 ms, cộng thêm 610 s cho GitHub, giới hạn output Git 32 MiB, Bandit 180 s, cache 8 scan.

## 12. Meeting Minutes v8.0 và Reflection v5.0

Mình **chỉ sửa vai trò**, vì đây là biên bản và cảm nhận của nhóm.

- Bảng Approvals của cả hai file: sửa vai trò theo Proposal.
- Meeting Minutes, Table 3: "Nhật's extractor…, Dương presents…, Tú checks installation" → **Dương** làm extractor, **Tú** làm phần VS Code, **Nhật** kiểm tra cài đặt.
- Meeting Minutes, Table 8: người bàn giao là **Dương**.

### Còn lại, nhóm phải tự quyết vì không có dữ liệu để sửa

Ngày họp trong Meeting Minutes không khớp lịch sprint hiện tại (Sprint 1: 03/09–07/10; Sprint 2: 08/10–04/11; …). Nhiều buổi họp còn nhắc tới sự việc **xảy ra sau ngày họp**:

| Buổi họp | Ngày ghi | Nội dung nhắc tới | Sự việc xảy ra ngày |
|---|---|---|---|
| Sprint 1 Review | 15/09 | Bằng chứng | 23–24/10 |
| Sprint 2 Review | 29/09 | Lần chạy test | 29/10 |
| Sprint 3 Review | 13/10 | Kết quả holdout v6/v7 | 18–23/11 |
| Sprint 6 Planning | 12/11 | Bản 0.4.1 | 30/11 |
| Sprint 6 Review | 24/11 | Bản 0.5.0 | 02/12 |

Ô "Reporting Period" của tài liệu còn tự ghi "Proposed meeting dates … follow the sprint plan", tức ngày họp là ngày đề xuất, không phải ngày thật.

Mình không tự đổi ngày hay nội dung họp, vì làm vậy là bịa biên bản. Nhóm cần ghi lại ngày và nội dung các buổi họp có thật.

Reflection: nội dung của Tú nói về QA và kiểm tra máy sạch. Theo Git, Tú chủ yếu làm frontend, còn bộ Docker clean-machine do commit của Phụng thêm vào. Mỗi người nên tự đọc lại phần của mình.

## 13. Sửa trong repo

- `README.md` dòng 107: "Người dùng extension chỉ cần Python 3.10" → **3.12** (`MIN_PYTHON = [3, 12]`).
- Chưa commit.

## 14. Việc còn lại

1. (Xong) Sprint Backlog đã ghi.
2. Chạy 22 case thủ công trong VS Code Desktop (Test Case v3.0, ô Actual Result đang trống) và lưu ảnh làm bằng chứng.
3. Xin mentor xác nhận FR-07 (Code Health). Hiện Product Backlog, User Stories và Architecture đều ghi "pending mentor approval".
4. Meeting Minutes: ghi lại ngày và nội dung họp thật (mục 12).
5. Mở các file trong Word/Excel để xem lại trình bày. Mình chỉ kiểm nội dung chữ; Excel sẽ tự tính lại công thức khi mở.
