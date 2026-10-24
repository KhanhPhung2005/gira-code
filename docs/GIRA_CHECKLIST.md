# GIRA — checklist triển khai

**Ngày lập:** 16/10/2026. `[ ]` = chưa xác minh Done; `[x]` = đã đạt tiêu chí và có bằng chứng trong [worklog](GIRA_WORKLOG.md). Không đánh dấu theo ngày dự kiến. Owner là đề xuất theo Project Plan; nhóm xác nhận khi nhận việc.

| ID | Owner | PB liên quan | Việc và tiêu chí Done | Trạng thái |
| --- | --- | --- | --- | --- |
| CK-000 | Codex | — | Lập plan/checklist/worklog/AGENTS; các file tồn tại, liên kết đọc được và trạng thái code không bị ghi Done giả | [x] |
| CK-001 | Phụng/Tú | PB25 | Xác định repo code, commit, toolchain, tests/lockfiles; ghi audit | [x] |
| CK-002 | Phụng | PB05/06/13 | Xác minh Proposal/target/label/mốc duyệt và quyết định data gate; giải thích được nguồn dữ liệu/nhãn | [ ] |
| CK-003 | Tú/Nhật | PB03/04 | Tạo fixture Git/Python tái lập được, có expected results và edge cases | [ ] |
| CK-004 | Nhật/Dương | PB02/07/09 | Chốt versioned API/result/feature schema và ví dụ JSON FE/BE dùng chung | [ ] |
| CK-005 | Nhật | PB01/02/18 | Validate local repo/path/ref; pin full SHA; Git CLI argument arrays; test invalid inputs | [ ] |
| CK-006 | Nhật | PB03 | Đọc tree/blob/history/diff, xử lý rename/shallow/binary; test fixture | [ ] |
| CK-007 | Nhật | PB03/04/09 | Tính churn/frequency/contributors và quality flags; fixture khớp expected values | [ ] |
| CK-008 | Nhật | PB04/15 | Trích Python functions bằng AST/tokenizer; complexity và rule versioned; test syntax errors | [ ] |
| CK-009 | Nhật | PB20/21 | SQLite migration cho jobs/features/results và schema version; migration test | [ ] |
| CK-010 | Nhật | PB02/18/21 | FastAPI local scan/status/result, session token, timeout; integration test | [ ] |
| CK-011 | Dương | PB14/26 | Extension command Scan chọn repo/revision, hiển thị trạng thái/lỗi từ API thật | [ ] |
| CK-012 | Dương | PB07/08/09 | Danh sách file/ranking/evidence/warnings phản ánh result schema; UI test | [ ] |
| CK-013 | Dương | PB15/16 | Function priority, decoration/hover và source navigation đúng commit; test stale | [ ] |
| CK-014 | Nhật/Dương | PB11/17 | Report và CSV chứa score/evidence/version/limits; kiểm CSV parse và file/function semantics | [ ] |
| CK-015 | Phụng/Tú | PB05/22 | Dataset manifest, label evidence, UNKNOWN, maturity/follow-up; audit mẫu và ghi gate pass/fail | [ ] |
| CK-016 | Phụng | PB06/13/322 | Temporal split; Dummy/churn/LR/RF; train-only preprocessing; evaluation và model card | [ ] |
| CK-017 | Nhật/Phụng | PB06/07/20 | Trusted model artifact, schema check, pinned version, inference và rollback; test mismatch | [ ] |
| CK-018 | Tú/Nhật | PB18/21/24 | Test path/token/privacy/failure, timeout giữ report cũ, không chạy source repo | [ ] |
| CK-019 | Tú | PB19/20 | Benchmark có repo/máy/config/giới hạn; kết quả và bottleneck được ghi | [ ] |
| CK-020 | Tú/Dương | PB27/26 | Cài sạch VSIX/service/model trên máy khác, manual Scan và report/CSV chạy được | [ ] |
| CK-021 | Cả nhóm | PB25/27 | SRS, SDD, User Manual, test report, demo/slides khớp phiên bản được giao | [ ] |
| CK-022 | Phụng/Tú | PB05/06/13 | Chọn paper/phương pháp phù hợp; ghi bài toán/dataset/features/target, điểm áp dụng và điểm khác GIRA; review nguồn/model tham khảo | [ ] |
| CK-023 | Codex | — | Đưa góp ý thầy vào plan/quy trình AI và tạo sổ kiến thức; kiểm liên kết và không thay Must scope | [x] |
| CK-024 | Phụng/Tú | PB25 | Cài Python 3.15 cho BE; terminal thành viên chạy `py -3.15 --version`, ghi đường dẫn và lệnh kiểm tra | [x] |
| CK-025 | Nhật/Phụng/Tú | PB25/06 | Tạo môi trường Python 3.15, kiểm install/import/test FastAPI, NumPy, pandas, scikit-learn, pytest và các dependency đã chốt; lock exact versions | [x] |
| CK-026 | Codex | — | Đổi baseline Python trong tài liệu làm việc sang 3.15, giữ nguyên mã task Excel `3.12`, ghi rõ compatibility chưa kiểm | [x] |
| CK-027 | Phụng/Tú | PB25 | Tạo `.gitignore` tối thiểu; `git status --short` không liệt kê `.venv` | [x] |
| CK-028 | Phụng/Tú | PB25 | Tạo README ngắn cho repo và commit khởi tạo chứa README + `.gitignore`; `git status` sạch | [x] |
| CK-029 | Phụng/Tú | PB25 | Tạo GitHub repo cho nhóm, kết nối `origin`, push `main` và mời thành viên; kiểm remote/branch trên GitHub | [ ] |
| CK-030 | Phụng; Nhật/Tú review | PB01–04/09 | Lệnh scan repo Python local + revision xuất JSON file metrics từ nhiều commit; fixture ≥3 commit/2 tác giả và test expected values pass | [x] |
| CK-031 | Codex | — | Soạn hướng dẫn CK-030 và kiểm code mẫu đọc đúng commit hiện có; giữ CK-030 mở đến khi có fixture/test | [x] |
| CK-032 | Nhật/Dương | PB02/14/17/18 | Chốt request/response/error contract đầu tiên cho scan từ JSON CK-030; có ví dụ valid/invalid revision, schema version và BE/FE review | [ ] |
| CK-033 | Codex | PB07/08/09/14/15/16/17/26 | Tóm yêu cầu UI V1 từ Proposal, Project Plan, User Story và Architecture thành một prompt Stitch có luồng màn hình, dữ liệu file/function và giới hạn thiết kế; đối chiếu nguồn, không ngụ ý tính năng đã có code | [ ] |
| CK-034 | Phụng/Codex; nhóm review | PB03/27 | Thử đóng gói CLI Git metrics CK-030: Dockerfile/.dockerignore được commit, image build và quét đúng fixture cùng repo code, có hash artifact và review giới hạn; không coi đây là release VSIX/service/model | [ ] |

## Mẫu thêm việc

Thêm một dòng `CK-033` trở đi với owner, PB, đầu ra kiểm được và `[ ]`. Nếu một việc quá lớn, chia nhỏ thành đầu ra độc lập. Trong worklog, dẫn ID này, kết quả test và bằng chứng cụ thể trước khi đổi `[x]`.

**Done cho mọi việc code:** ngoài test và review, tác giả cần có mục giải thích tương ứng trong [sổ kiến thức](GIRA_LEARNING_NOTES.md) và tự trình bày lại được. Sau mỗi chức năng hoàn chỉnh, nhóm tổng kết tính năng/bằng chứng/giới hạn để xin thầy góp ý; chưa gửi khi chưa được nhóm kiểm.

