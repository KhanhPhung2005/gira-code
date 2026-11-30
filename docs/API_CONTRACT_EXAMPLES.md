# Contract API Sprint 1 — bản nháp để Nhật/Dương review

> **Cập nhật 29/11/2026:** `risk_score` đã bị gỡ khỏi dự án. Backend không còn `risk_scoring.py`, `research_labeling.py`, cờ `--risk-score-enablement` hay `--research-labeling`. API không còn trường `risk_score`/`official_risk_score_enabled`. FR-07 nay là Code Health và hotspot. Các đoạn nói về risk_score bên dưới chỉ còn giá trị lịch sử.


Phạm vi BE-S1-02, Task 1.10–1.12. Chưa có xác nhận review hoặc Done.
Đối chiếu ban đầu: README chỉ mô tả MVP; repository chưa có HTTP handler, AGENTS.md
hay roadmap BE/FE. Giữ các model request/accepted/reused/status/error và đường dẫn
`/api/v1/scans/{scan_id}` đã có trong tài liệu/test. Bổ sung prototype tại
`backend/api.py`, dùng `backend/scan_history.py` thật. Bản checkout thực hiện ở
`C:\Users\PC\OneDrive\Máy tính\GIRA\gira-code`; `D:\CAPSTONE\gira-code` không tồn tại
trong môi trường này. Baseline đầu vào: `86698bb1d7267b884c00e4362c57643cb0b1193d`.

## Khởi động và kiến trúc engine–extension

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-api-test.lock.txt
$env:GIRA_SESSION_TOKEN = [guid]::NewGuid().ToString('N')
.venv\Scripts\python -m backend.api --repository . --port 8765
```

Extension quản lý process, chọn cổng, tạo token ngẫu nhiên cho mỗi session, truyền
qua biến môi trường và giữ token trong bộ nhớ; không ghi vào URL/log/fixture.
Engine bind cố định `127.0.0.1`, một worker, một workspace Git cấu hình khi start.
Extension gọi health có timeout/readiness trước khi submit; shutdown khi session kết thúc.
Không có endpoint `/start`: start là tạo process; health chỉ chứng minh HTTP đã sẵn sàng,
không chứng minh model/ML đã tải. Test process dùng readiness tối đa 15 giây, HTTP timeout
3 giây và terminate/kill có timeout ở finally. Chưa kiểm chứng VS Code extension thật.
Browser webview nên gọi qua extension host; chưa có CORS/browser integration.
Không expose ra LAN; token là cơ chế prototype, chưa phải hệ thống tài khoản.

## Endpoint và body

Tất cả route (kể cả health, route không tồn tại) yêu cầu
`Authorization: Bearer <session-token>`. Thiếu/sai/khác cú pháp → 401
[`error-token.json`](../backend/fixtures/api-v1/error-token.json), không tạo scan.
Không có header X-Request-ID bắt buộc: server tạo UUID `error.request_id` cho từng lỗi.
Không echo token, exception hoặc đường dẫn cá nhân vào body.

| Method, đường dẫn | HTTP và body | Fixture dưới `backend/fixtures/api-v1/` |
| --- | --- | --- |
| GET `/api/v1/health` | 200 Health | `health.json` |
| POST `/api/v1/scans` | 202 ScanAccepted; 200 ScanReused khi tìm được kết quả | `request.json`, `accepted.json`, `reused.json` |
| GET `/api/v1/scans/{scan_id}` | 200 ScanStatus, kể cả scan thất bại | `status-accepted/running/completed/failed.json` |
| GET `/api/v1/scans/{scan_id}/result` | 200 ScanResult chỉ khi completed | `result-success.json`, `result-empty.json`, `warning-dirty.json` |
| POST đầu vào sai | 422 ApiErrorResponse | `error-validation.json`, `error-revision.json`, `error-workspace.json` |
| GET ID sai/không tồn tại (status hoặc result) | 404 ApiErrorResponse | `error-not-found.json` |
| GET result khi accepted/running/failed | 409 ApiErrorResponse | `error-result.json` |
| Route/method khác | 404/405 ApiErrorResponse, code HTTP_ERROR | Không có fixture thiết kế hành vi tương lai |

Không có alias `/scans` ngoài prefix `/api/v1`. FE theo `status_url`, sau completed
lấy `${status_url}/result`; trường hợp reused theo `result_url`.
Polling có thể bỏ qua trạng thái ngắn; không giả định FE sẽ thấy mọi transition.

## Trường dữ liệu và version

Pydantic là model thực thi tại `backend/api_contracts.py`. JSON Schema snapshot ở
`backend/schemas/`; `file-git-v1-draft.schema.json` là draft feature schema Task 1.10.
Mọi model cấm trường lạ; request/status chấp nhận UUID/datetime đã JSON-decode. Boolean phải là boolean thật, bộ đếm phải là số nguyên; feature metrics vẫn strict. UUID/datetime trên wire là chuỗi JSON.
Các fixture là nguồn mẫu dùng chung, không copy body vào tài liệu.

| Model / trường | Bắt buộc, nullable, ý nghĩa |
| --- | --- |
| Request: repository_id, revision, model_id, configuration_id, reuse_completed | repository_id là UUID; prototype mặc định `5f1c2b1a-7c3e-4a5b-9d10-0a1b2c3d4e5f`, có thể cấu hình bằng --repository-id khi start, chưa có đăng ký repository. Model/config là `git-metrics-only`/`python-mvp-v1`. reuse_completed mặc định true; revision phải là ref hợp lệ, không khoảng trắng, option hoặc `..`. |
| Accepted: scan_id, status, reused, full_commit_hash, status_url | Tất cả bắt buộc; status=accepted, reused=false; hash 40 hoặc 64 ký tự hex sau resolve commit. |
| Reused: scan_id, status, reused, full_commit_hash, status_url, result_url | Tất cả bắt buộc; completed/true. Cache theo commit đã resolve và snapshot dirty trong cùng repository/model/config cố định. |
| Status: scan_id, status, processed_files | Bắt buộc; processed_files là số file đã có output, không phải % thời gian. |
| Status: phase, progress_percent, total_files, started_at, deadline_at | Tùy chọn, mặc định null; timestamp UTC có timezone; % 0–100. Prototype không có deadline/cancellation; deadline_at luôn null. |
| Status: warnings, error | Tùy chọn, mặc định [] và null. failed/timed_out bắt buộc error; các trạng thái khác cấm error. |
| Result: result_schema_version, feature_schema_version | Bắt buộc; `git-report-s1-v1`, `file-git-v1-draft`; khác với CLI `git-metrics-demo-2`. |
| Result: scan_id, repository_id, revision, full_commit_hash, files, warnings | Bắt buộc; revision là chuỗi đầu vào của scan gốc, hash là commit đã pin. Reuse giữ provenance scan gốc, có thể khác alias revision request mới. |
| File: path, added_lines, deleted_lines, churn, touching_commits, contributor_count | Bắt buộc, không null; số nguyên không âm; churn=added+deleted. Path tương đối repo, `/` phân cách; cấm absolute/backslash/`..`. |
| File: risk_score, functions | Tùy chọn, mặc định null; hiện chỉ chấp nhận null vì chưa triển khai scoring/phân tích hàm. |
| Error: code, message, request_id, retryable; details | Bốn trường đầu bắt buộc; request_id nullable cho worker; details nhận giá trị JSON, mặc định {}; prototype hiện retryable=false. |
| Health: status, api_version, engine_mode | Bắt buộc, ready/v1/git-metrics-prototype. |

Null nghĩa chưa có/không hỗ trợ/không biết; 0 nghĩa đo được bằng 0.
Không đổi risk_score null thành 0 hoặc nhãn negative. `files: []` là scan thành công
không có Python file có metrics; `functions: null` không phải đã phân tích mà không thấy hàm.
CLI chỉ tính Python file còn tồn tại ở revision và có numstat đọc được; lịch sử không gồm
merge commits. Không phải LOC hiện tại, complexity hay dự đoán bug. `touching_commits`
đếm mỗi commit một lần cho mỗi file, có nối lịch sử rename theo ngưỡng -M50%; đường dẫn đọc bằng bytes/NUL rồi decode UTF-8. Symlink/submodule bị loại. Rename thuần không tăng churn nhưng vẫn tăng touching_commits.

## Trạng thái, lỗi, cảnh báo

Luồng thực: accepted → running → completed hoặc failed; completed/failed là kết thúc.
Model cũ giữ `timed_out` để tương thích draft; scheduler prototype **chưa phát sinh**
trạng thái này, không có fixture HTTP giả cho timeout. Chưa có cancel/retry endpoint.
`accepted` trong phản hồi POST khác với status snapshot có cùng tên.
Progress chưa đo được nên null khi accepted/running/failed; completed=100,
processed_files=total_files=len(files). Worker có thể kết thúc trước lần poll đầu.

| Code | Lớp | FE xử lý |
| --- | --- | --- |
| VALIDATION_ERROR | HTTP 422 | Sửa input/ID; không có scan mới |
| REVISION_INVALID | HTTP 422 | Yêu cầu revision hợp lệ; không có scan mới |
| WORKSPACE_NOT_GIT | HTTP 422 | Chọn workspace Git; không có scan mới |
| TOKEN_INVALID | HTTP 401 | Kiểm tra session/engine token; không retry mù |
| SCAN_NOT_FOUND | HTTP 404 | Bỏ liên kết scan cũ, đề nghị scan lại |
| RESULT_NOT_READY | HTTP 409 | Poll nếu đang chạy; dừng nếu failed |
| WORKER_FAILED | Status HTTP 200 sau POST 202 | Hiện lỗi scan, không hiển thị report thành công mới |
| DIRTY_WORKING_TREE | warnings ở status/result | Báo chỉ phân tích commit đã pin, bỏ qua sửa đổi chưa commit |

Collector trả warning code/path/commit; API chuyển thành ReportWarning có code, severity, scope, message, file_path, function_key, next_action. FE hiển thị message và fallback cho code lạ; không xem warning là scan thất bại. Dirty kiểm tra lúc submit;
Git metrics chạy theo SHA, không đọc nội dung sửa đổi chưa commit.

## Bàn giao cho Dương và persistence

Dương đọc trực tiếp JSON dưới [`backend/fixtures/api-v1`](../backend/fixtures/api-v1).
Dùng `request.json` làm payload; dùng status fixtures dựng pending/progress/success/error;
`result-empty.json` dựng empty state. Các ID/SHA/time trong JSON là dữ liệu mẫu cố định,
không phải tài nguyên đăng ký; tests kiểm UUID, hash thật, timestamp timezone và URL trước
khi chuẩn hóa hai trường ID/hash để so sánh report với fixture.

| Nhu cầu FE | Trường JSON |
| --- | --- |
| Thanh tiến độ/phase | status, phase, progress_percent; null → indeterminate |
| Số file | processed_files, total_files; null → chưa biết |
| Danh sách report | files[].path và năm Git metrics |
| Nhãn chưa commit | warnings[].code bằng DIRTY_WORKING_TREE |
| Revision đang xem | revision + full_commit_hash; không dùng HEAD làm SHA |
| Điểm/nhãn risk | risk_score=null; hiện trạng thái chưa hỗ trợ |
| Điều hướng hàm | Chưa hỗ trợ HTTP; chỉ `design-only-functions.json` |
| Lỗi submit / lỗi job | error.code của HTTP / status.error.code |

`design-only-functions.json` đánh dấu implemented=false; không deserialize thành
ScanResult hay đưa vào report thật. Quy ước đề xuất cho thiết kế: start_line/end_line
1-based, inclusive, theo blob của full_commit_hash; name là tên hàm hiển thị.
Chưa có column, qualified name hoặc AST mapping; mọi quyết định này pending review.
Report thật không có report_id, checksum model, pagination, CSV hoặc function location.

Quyết định prototype đã code: in-memory, không TTL, giữ đến process kết thúc; không lưu
đĩa. Restart mất toàn bộ scan/cache, token do extension tạo lại; scan_id cũ trả 404.
GET không tự tạo lại scan. `reuse_completed=true` chỉ tái sử dụng completed cùng SHA
với repo/model/config cố định; nếu không có thì 202. Không reuse failed. Vòng đời dài,
TTL/giới hạn bộ nhớ, disk persistence, concurrency quota và recovery sau crash là proposal
pending; prototype không phù hợp repo lớn hoặc nhiều session đồng thời.

Nhật/Dương cần review endpoint/body/version, mapping null, progress, unknown warning,
empty/failure UI, reuse provenance và session lifecycle. Nhóm model/thầy cần xác nhận
baseline, threshold, định nghĩa positive/negative và policy nhãn: **pending**.
Không có bằng chứng Nhật, Dương hoặc thầy đã duyệt; không đánh dấu task Done.

Bằng chứng kiểm thử: [SPRINT1_BACKEND_EVIDENCE.md](SPRINT1_BACKEND_EVIDENCE.md).


## Bổ sung kiểm tra reuse và đường dẫn

Reuse chỉ áp dụng khi SHA và snapshot cảnh báo dirty lúc submit trùng scan gốc.
Nếu trạng thái sạch/dirty thay đổi, POST trả 202 tạo scan mới; report cũ không bị sửa.
FE xử lý cả 200 reused và 202 accepted dù request có reuse_completed=true.
Collector đọc đường dẫn UTF-8 bằng bản ghi NUL, hỗ trợ khoảng trắng và Unicode.
Rename được nối lịch sử bằng -M50%; không cộng lại toàn bộ nội dung khi rename thuần. Heuristic có thể không nhận ra rename nếu nội dung thay đổi nhiều.

## Bản ghi review Nhật–Dương

| Vấn đề | Đề xuất BE | Nhu cầu FE | Quyết định | Người xác nhận | Trạng thái |
| --- | --- | --- | --- | --- | --- |
| Endpoint/mã lỗi | Theo bảng contract | Cần đối chiếu UI | Chưa chốt | Chưa có | pending |
| null/progress/empty | null khác 0; progress indeterminate | Cần preview | Chưa chốt | Chưa có | pending |
| Reuse/dirty | Chỉ reuse cùng snapshot dirty | Xử lý 200 và 202 | Chưa chốt | Chưa có | pending |
| Session/restart | Token mới; scan cũ 404 | Xử lý mất session | Chưa chốt | Chưa có | pending |
| Function | Chỉ design-only, line 1-based inclusive | Preview tách report thật | Chưa chốt | Chưa có | pending |
| Persistence | In-memory cho prototype | Thông báo mất scan khi restart | Chưa chốt | Chưa có | pending |
| Baseline/policy nhãn | Chờ nhóm/thầy | Không suy diễn risk từ null | Chưa chốt | Chưa có | pending |


## Tích hợp develop vào feature (chờ review)

- Scanner trả bytes ở helper git(); API decode SHA thành ASCII trước khi tạo model.
- Warnings ở status/result đều là ReportWarning có cấu trúc, không còn chuỗi.
- Error details cho phép giá trị JSON; request_id có thể null cho lỗi worker.
- ScanAccepted dùng chung envelope accepted/completed; ScanReused giữ tên model riêng,
  có cả status_url và result_url. Response mới có result_url=null.
- Timestamp vẫn phải có timezone; processed_files không được vượt total_files.
- Không bắt buộc X-Request-ID: HTTP errors tạo UUID phía server; worker dùng null.
  Đây là hành vi prototype thực thi, khác ví dụ thiết kế trước đây của develop.
- JSON fixture/schema đã tái sinh; FE phải dùng bản mới sau merge này.
- Python mục tiêu 3.12; môi trường kiểm thử hiện có 3.14. Không tuyên bố đã test 3.12.

## Sprint 2: repository binding discovery

`GET /api/v1/repository` yêu cầu cùng bearer session token như các route khác. Response 200 gồm:

```json
{
  "repository_id": "5f1c2b1a-7c3e-4a5b-9d10-0a1b2c3d4e5f",
  "root_path": "C:/Projects/example",
  "warnings": []
}
```

`root_path` là đường dẫn Git root tuyệt đối đã resolve trên máy chạy backend (giá trị ví dụ ở trên chỉ minh họa). `warnings` dùng cấu trúc ReportWarning hiện có; dirty working tree trả DIRTY_WORKING_TREE. Repo không Git hoặc không truy cập được trả 422/WORKSPACE_NOT_GIT; token sai trả 401/TOKEN_INVALID. Endpoint không kiểm revision; revision được xác nhận ở POST /scans như trước.

Extension so sánh root này với workspace local trước khi gửi repository_id vào ScanRequest. Không gửi đường dẫn workspace để yêu cầu backend chuyển repo. Backend hiện chỉ phục vụ repository được truyền khi startup. Endpoint là bổ sung cho Sprint 2; không đổi schema/fixtures của các response Sprint 1.


## Function API — quyết định đã chốt ngày 26/10/2026

Người dùng đã xác nhận các quy tắc sau. Đây là quyết định contract để triển khai, không phải xác nhận endpoint đã hoạt động.

- Endpoint riêng: `GET /api/v1/scans/{scan_id}/functions`; không nhúng toàn bộ danh sách function vào kết quả scan.
- Phân trang: mặc định `limit=100`, tối đa `limit=500`.
- Vị trí: `start_line` và `end_line` là số dòng 1-based, inclusive.
- Function có: `file_path`, `qualified_name`, `definition_index`, `raw_complexity`, `priority_percentile`, `eligibility`, `reason`, `function_policy_version`, `evidence`, cùng các trường vị trí dòng nêu trên.
- Phân tích thành công nhưng không có function: trả danh sách rỗng hợp lệ.
- Lỗi cú pháp một phần: trả warning, không đánh đồng với kết quả không có function.
- Không gán complexity hoặc percentile bằng 0 khi chưa có dữ liệu. Giá trị 0 thực sự của percentile, nếu được policy cho phép và tính ra, khác với giá trị giả thay cho thiếu dữ liệu.

Các chi tiết chưa được chốt trong xác nhận này: response envelope/cursor và thứ tự phân trang; enum eligibility và reason codes; quy tắc definition_index; cấu trúc evidence; cách tính complexity/percentile và version policy; metadata coverage và ảnh hưởng của lỗi toàn bộ đến trạng thái scan; schema version cụ thể. Các đề xuất tương ứng trong review vẫn cần được định nghĩa rõ khi triển khai, không coi là đã được xác nhận toàn bộ.
