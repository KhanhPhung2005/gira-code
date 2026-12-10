# Sửa tài liệu: churn là thứ tự review nền tảng, ML là phần bổ sung (06/12/2026)

Đối chiếu với code trên main 4774d7e (release 0.5.1):
- `backend/review_priority.py`: thứ tự review chính thức `within_repo_top20_log_churn_v3`, không giới hạn số file tối thiểu.
- `backend/ml_ranking.py`: `rank_v6`, `experimental_ml_ranking`, `official: False`, `official_ranking = within_repo_top20_log_churn_v3`, `FAIL_KEEP_CHURN` (delta CI95 [-0.022, 0.098]), `TOO_FEW_FILES` khi dưới 3 file.

Bằng chứng chạy ngày 06/12/2026:
- `pytest backend/tests/test_ml_ranking.py backend/tests/test_review_priority.py`: 20 passed.
- `extension/test/file-context.test.cjs`: 3 pass.

Bản gốc được lưu ở `D:\CAPSTONE\Document\_backup_2026-12-06_churn_nen_tang`.

## Đã sửa

| Tài liệu | Nội dung |
|---|---|
| Proposal v1.3 | Câu mục tiêu, Bảng 3, FR-05, FR-06, mục 12.1 và 12.3 (bước 5), ghi chú dòng 1.3. Mục 12.2 đổi từ kiểu Caption thành tiêu đề. Vẽ lại Hình 2: "Churn Ranking (official review order)", "ML Ranking (experimental, optional)", "Frozen ML Parameters". Vẽ lại sơ đồ System Context. |
| Architecture v4_1 | FR-05/06; đầu ra cho Developer; bỏ "approve frozen model"; ML Maintainer (rank_v6 không qua cổng nên chỉ là góc nhìn bổ sung); E04 "Frozen ML parameters"; E05; UC04 bước 3; UC10. Vẽ lại sơ đồ System Context và Hình 5 bước 16 (churn official, ml-ranking experimental). |
| User Stories v2.2 | US-15 (ML chỉ là góc nhìn bổ sung trừ khi chứng minh tốt hơn churn); "As an ML maintainer". |
| Test Case FINAL / Print | Tên module đúng bảng (22 tiêu đề). Ô "Fail" trong 23 bảng đầu module. TC_S4_021 và TC_S4_022 trước ghi Fail cho hành vi đúng thiết kế; nay ghi Pass, có dẫn test đã chạy. TC_S4_003 đổi tên. Bằng chứng tier cho TC_S4_024/025/026/038. TC_S4_026 sửa thành "Tier 2 (ML only) và Tier 3 (neither)". Tổng: 452 Pass / 35 Fail / 13 Pending / 500. |
| Test Case Sprint1–6 xlsx | Các dòng giống bản Word. Ô B1 của mỗi sheet module ghi đúng tên module (trước đây là "FE12-ML Defect Risk Random Forest", "FE09-SC" và các mã khác chép nhầm). Test report Sprint 4: 61 Pass / 3 Fail. |

Proposal và Architecture đã được làm mới mục lục và trường bằng Word.

## Không cần sửa (đã đúng hướng)

- Project Plan, Test Plan, Database Design, UI Design, Code Standard, Reflection.
- Architecture: Hình 2, 3, 4, 6.
- ERD và các ảnh chụp giao diện.

## Cố ý giữ nguyên

- Tên đề tài "Git History-Based Defect Prediction with VS Code Integration".
- Các dòng lịch sử sửa đổi cũ, ví dụ Test Plan dòng 2.0 và Sprint2 Overview D26 "ML Pilot … Defect Risk KPI".
- Meeting Minutes, vì là biên bản.

## Cần nhóm quyết định

Test Case FINAL v3.1 hiện có 500 ca. Khoảng 450 ca là dòng mẫu chung chung ("executes accurately per Proposal v1.3 & v0.5.1 schema", "Verified (test_x.py)"). Một số ca "boundary" Fail mô tả hành vi đúng như thể là lỗi.

Test Plan v3.1 lại mô tả Test Case v3.0 có 198 ca (176 PASS, 22 chạy tay). Bản sao lưu 03/12 có 216 ca dựa trên bằng chứng.

Lần này chỉ sửa các chỗ sai về ML/churn trong bộ 500 ca. Nhóm cần chọn bộ chính thức.
