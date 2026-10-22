# Bàn giao phần đã tham gia để chuyển sang Design UI

Ngày lập: 2026-10-22. Người giao: Phụng (theo worklog GIRA). Người nhận: **chưa xác nhận**. Đây là bản bàn giao công việc đã tham gia, không phải biên bản nghiệm thu hay quyết định đổi Owner. Nhóm cập nhật `GIRA_CHECKLIST.md` và `GIRA_WORKLOG.md` sau khi người nhận xác nhận phạm vi.

## Mốc code bàn giao

Repository `gira-code`, nhánh `main`, commit `c37b4d2ba4eed9a5c7fa92da952d3b7b38d33014` đã push lên `origin/main` ngày 2026-10-22. Khi lập bản này, working tree sạch. Các file và commit cần đọc:

| Mục | Đầu ra đã có | Commit / file chính | Trạng thái checklist |
| --- | --- | --- | --- |
| CK-030 | CLI quét Git history của repo Python tại revision, pin full SHA và xuất file metrics JSON; fixture 3 commit/2 tác giả | `58d7aa6`; `backend/scan_history.py`, `backend/tests/test_scan_history.py` | `[x]` |
| CK-032 | Contract `ScanReused`, `ScanFailure`, quy tắc error ở `failed`/`timed_out`; ví dụ 200/202/lỗi và bảng ánh xạ Git metrics → result | `7e866b0`, `23d9907`, `c37b4d2`; `backend/api_contracts.py`, `backend/tests/test_api_contracts.py`, `docs/API_CONTRACT_EXAMPLES.md` | `[ ]` |
| CK-034 | Image Docker chạy CLI Git metrics, mount repo cần quét ở chế độ chỉ đọc | `8fbe057`; `Dockerfile`, `.dockerignore` | `[ ]` |

CK-005 (kiểm repo/path/ref) mới được chọn làm bước tiếp theo; lệnh kiểm đường dẫn không tồn tại **chưa có output từ người dùng**, nên chưa bàn giao như một kết quả đã hoàn thành.

## Các phần dữ liệu/nghiên cứu và setup Phụng đã tham gia

Các file bằng chứng sau nằm ở workspace `D:\CAPSTONE`, **không nằm trong repository GitHub**. Người nhận cần được chia sẻ chúng cùng checklist/worklog; bản bàn giao này chỉ chỉ ra vị trí và trạng thái, không thay thế các nguồn đó.

| Mục | Đã làm / bằng chứng | Còn lại |
| --- | --- | --- |
| CK-002 | Ghi cách hiểu sample tại snapshot và ba nhãn POSITIVE, OBSERVED_NEGATIVE, UNKNOWN trong `GIRA_LEARNING_NOTES.md`; worklog ghi phản hồi thầy ở mức định hướng | Chốt target, cửa sổ theo dõi và policy nhãn với nhóm/thầy; vẫn `[ ]` |
| CK-015 | Tập phân biệt metrics với nhãn; lập phiếu ứng viên `GIRA_LABEL_PILOT_CK015.md` cho issue/PR pytest #13974/#13976 và snapshot trước fix | Audit lineage/evidence, reviewer và policy trước khi gán nhãn; chưa đưa vào dataset, vẫn `[ ]` |
| CK-022 | Tóm tắt, so sánh hai paper trong `GIRA_TOM_TAT_HAI_PAPER_CK022.md` | Nhóm chọn phương pháp/paper áp dụng và review nguồn; vẫn `[ ]` |
| CK-029 | Tạo `origin`, push `main`; các commit mới nhất cũng đã push | Xác minh lời mời và quyền truy cập của các thành viên; vẫn `[ ]` |
| CK-024/025/027/028 | Baseline Python 3.15, dependency lock `f3b7bc8`, `.gitignore` và README đã được kiểm theo worklog | Các mục này đã `[x]`; clean install đầy đủ của sản phẩm là mục khác, chưa suy ra từ đây |

Các mục có Phụng trong cột Owner nhưng **chưa có đầu ra hoàn thành để bàn giao**, như CK-016 (train/evaluate LR/RF) và CK-017 (tích hợp model, cùng Nhật), vẫn giữ nguyên trạng thái `[ ]`. Nếu Phụng chuyển hẳn sang Design UI, nhóm cần chỉ định người nhận cả các mục này; bản nháp không tự đổi phạm vi ML Must.

## Bằng chứng chạy thật

- CK-030: fixture `sample.py` tại SHA `24d0dac9862718b7024ea27a9b886069c7b00dd8` trả `added_lines=4`, `deleted_lines=1`, `churn=5`, `touching_commits=3`, `contributor_count=2`, `warnings=[]`.
- CK-032: `backend/tests/test_api_contracts.py` đạt **16 passed**; toàn bộ `backend/tests` đạt **18 passed in 3.29s** ở lần kiểm 2026-10-22. Hai JSON ví dụ `failed`/`timed_out` đã được `ScanStatus.model_validate_json` chấp nhận. Chi tiết môi trường `TEMP`/Git safe.directory nằm trong worklog.
- CK-034: máy người giao build image, quét đúng fixture và repo code; tar image local có SHA-256 `B6F43878152D93CF32DB10446C6AA171A49196F37BA036C523A23B64C9EB1860`. Một thành viên khác clone repo, `docker build -t gira-code .` hoàn thành và `docker run --rm --mount "type=bind,source=$($PWD.Path),target=/repo,readonly" gira-code /repo HEAD` trả JSON 5 file Python, `warnings=[]`, revision `c37b4d2ba4eed9a5c7fa92da952d3b7b38d33014`; revision này khớp `git rev-parse HEAD` tại mốc bàn giao. Image trên máy thứ hai có ID `sha256:7f50e2843cadd287b88806c824d45c0d00a54ce64b055cd8392b97546823abb8`.
- Bốn commit `8fbe057`, `7e866b0`, `23d9907`, `c37b4d2` đã được push lên `main` (`0121243..c37b4d2`).

## Người nhận cần tiếp tục

1. **CK-032 — Nhật/Dương/BE-FE review:** chốt `result_schema_version`, manifest/result fields, score semantics và file unscored; thống nhất mã lỗi/FE next action. Sau đó bổ sung contract/test/ví dụ `GET /scans/{scan_id}/result`. Contract hiện có chưa phải HTTP service; chưa có DB, worker hay model score thật.
2. **CK-034 — nhóm review:** xác nhận giới hạn của image: chỉ chạy CLI thu thập Git metrics; chưa có service, VSIX, model hoặc report chấm điểm. Ghi người review và phản hồi vào worklog trước khi đổi checklist sang `[x]`.
3. **CK-005 — Nhật:** nếu nhận phần này, kiểm đường dẫn repo/ref sai, pin SHA và bổ sung test invalid inputs. Chưa có kết quả kiểm mới để nhận là Done.
4. **CK-002/015/022/029 và CK-016/017 — nhóm phân công lại:** đọc bảng dữ liệu/nghiên cứu ở trên, xác nhận ai nhận các việc còn mở và ai có quyền xem file bằng chứng ngoài repo. Không khởi động train khi data gate chưa đạt.

Không gán `score=0` hay model giả từ JSON `git-metrics-demo-1`. `schema_version` của CLI khác `result_schema_version` của report cuối.

## Nguồn đọc và việc chuyển sang Design UI

- Trong repo: [API contract examples](API_CONTRACT_EXAMPLES.md), `backend/api_contracts.py`, `backend/scan_history.py`, `Dockerfile`.
- Nguồn điều phối ngoài repo trong workspace GIRA: `GIRA_IMPLEMENTATION_PLAN.md`, `GIRA_CHECKLIST.md`, `GIRA_WORKLOG.md`, `GIRA_LEARNING_NOTES.md`; người nhận cần được chia sẻ các file này để dùng cùng một nguồn tiến độ. Thiết kế liên quan: `04_Luong_va_trang_thai.md`, `05_API_va_contracts.md`, `08_Thiet_ke_FE.md`, `10_Roadmap_FE.md`.
- Người giao muốn chuyển trọng tâm sang **Design UI**. Lát cắt gần nhất theo CK-033 là mô tả luồng `Scan → progress → report → file/function → source → CSV` và các trạng thái setup, lỗi, timeout, unscored, stale. UI mục tiêu là VS Code extension host và report webview; chưa có FE chạy thật trong repo này. Người nhận/nhóm xác nhận phần UI nào sẽ giao lại cho Phụng và cập nhật Owner trước khi đánh dấu tiến độ.

## Xác nhận bàn giao

- Người nhận và phần việc nhận: **chờ nhóm xác nhận**.
- Ngày xác nhận và kết quả review: **chưa có**.
- Sau xác nhận: cập nhật Owner trong checklist, ghi quyết định ở worklog và giữ các mục `[ ]` cho đến khi đủ tiêu chí Done.
