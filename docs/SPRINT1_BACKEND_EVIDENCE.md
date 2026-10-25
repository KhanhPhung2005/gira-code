# Bằng chứng Sprint 1 — Backend và Extension

Tài liệu tổng hợp bằng chứng backend ngày 2026-10-23 và extension ngày 2026-10-24. Các ghi chú chưa có FE bên dưới phản ánh snapshot backend ngày 2026-10-23; phần extension cập nhật nằm cuối tài liệu. Kết quả backend là bằng chứng lịch sử, không phải lần chạy lại cùng bộ test extension.


Trạng thái: implementation/test prototype; review Nhật/Dương/thầy **pending**.
Không đánh dấu BE-S1-02, 1.10, 1.11, 1.12 hoặc review chung Done.
Baseline checkout: `86698bb1d7267b884c00e4362c57643cb0b1193d`; thay đổi hiện chưa commit.
Không có `D:\CAPSTONE\gira-code`; thực hiện trên checkout được cung cấp tại
`C:\Users\PC\OneDrive\Máy tính\GIRA\gira-code`.

## Môi trường và tái lập

Python 3.14 trên Windows; dependency thực dùng trong `requirements-api-test.lock.txt`.
Không sửa lock ứng dụng cũ. FastAPI 0.161.1, Pydantic 2.14.1, Uvicorn 0.54.0,
HTTPX 0.28.1, pytest 9.1.1. Cài lần đầu bị sandbox chặn truy cập PyPI;
đã cài thành công sau khi cơ chế cấp quyền của môi trường cho phép.

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-api-test.lock.txt
New-Item -ItemType Directory -Force .test-tmp | Out-Null
.venv\Scripts\python -m pytest backend/tests -q --basetemp=.test-tmp/recheck-all --tb=short
```

Không dùng thư mục temp mặc định do quyền đọc `pytest-of-PC` bị chặn trong sandbox.
`.test-tmp/` được ignore. Dùng basetemp mới nếu muốn giữ artefact lần chạy trước.

## Các lớp bằng chứng tách biệt

Các lệnh đã chạy thực tế:

```powershell
.venv\Scripts\python -m pytest backend/tests/test_api_contracts.py backend/tests/test_api_prototype.py -q -k 'not routes and not worker_failure and not workspace_and_dirty and not http and not restart_loses_scan' --tb=short
.venv\Scripts\python -m pytest backend/tests/test_api_prototype.py -q -k 'routes or worker_failure or workspace_and_dirty or restart_loses_scan' --basetemp=.test-tmp/recheck-routes --tb=short
.venv\Scripts\python -m pytest backend/tests/test_api_prototype.py -q -k http --basetemp=.test-tmp/recheck-http --tb=short
```

| Lớp | Kết quả | Phạm vi |
| --- | --- | --- |
| Model/contract | 27 passed, 7 deselected | JSON fixture thực qua Pydantic; strict types, trường lạ, SHA, trạng thái/error, metric âm, churn sai, path thoát repo/Windows absolute, fake score/function bị từ chối; JSON Schema snapshot khớp model. Không phải bằng chứng endpoint. |
| Route TestClient | 4 passed, 14 deselected | Handler thực, health/token, submit/status/result, revision/validation, workspace không Git, dirty, failure với runner stub, restart tạo app mới mất scan/token cũ. |
| HTTP process loopback | 3 passed, 15 deselected | Uvicorn process riêng, readiness/timeout/cleanup, health, thiếu/sai token, POST 202, GET status/result, input sai/revision sai, ID lạ, reuse 200, dirty, report rỗng, worker failed và result 409. |

Mỗi lần chạy có 1 warning từ dependency: Starlette deprecates HTTPX TestClient adapter,
đề xuất httpx2. Warning không làm test thất bại; chưa đổi sang httpx2 trong Sprint 1.

`test_http_process`: Git repository tạm thật, commit thật, full SHA so với `rev-parse`;
metrics từ collector thật. Làm dirty nhưng result vẫn theo commit. Tạo commit xóa file
để kiểm tra files=[] và total_files=0. Xóa blob trong **repo tạm của test** sau đó submit
revision cũ: resolve thành công, worker Git thật thất bại; status HTTP 200/failed, result 409.
Không mock HTTP response. Các fixture UUID/SHA cố định chỉ được chuẩn hóa sau khi kiểm tra
UUID, SHA thực, URL đúng scan_id, timestamp có timezone, số file và toàn bộ body report.

`test_http_running_then_failure`: Uvicorn/HTTP thật; **chỉ worker là stub** chờ gate file.
Chứng minh running với progress/total_files=null, result 409 trước khi hoàn tất;
release gate gây WORKER_FAILED và result vẫn 409. Startup tối đa 15 giây, HTTP timeout
3 giây, poll bounded, finally terminate/wait 5 giây rồi kill/wait nếu cần.

## Phần thật, stub và chưa kiểm chứng

- Thật: loopback HTTP, session bearer gate mọi route, request validation, Git revision pin,
  Git metrics, warning dirty, cache/reuse và job state in-memory.
- Stub: worker lỗi/gate trong test được chỉ rõ; không dùng stub trong CLI engine.
- Chỉ thiết kế: `design-only-functions.json`; không phải body report endpoint.
- Không có ML, risk label/score, phân tích AST/hàm, persistence production hoặc timeout
  scheduler. `timed_out` chỉ còn là model draft cũ, không tuyên bố HTTP đã phát trạng thái này.
- Restart có kiểm tra ở route và process HTTP qua test_http_session_lifecycle; token cũ bị từ chối, scan cũ trả 404. Workspace-not-Git cũng được kiểm tra qua process HTTP. Chưa kiểm tra crash recovery.
- Chưa kiểm chứng VS Code extension/webview thật, repo lớn, concurrency/load,
  crash recovery và policy nhãn. Sau merge develop, rename nối lịch sử theo heuristic -M50%; khoảng trắng/Unicode có regression test.
- Baseline/threshold/positive-negative chưa được nhóm/thầy xác nhận: pending.

Dương dùng `backend/fixtures/api-v1/*.json`; mapping màn hình và trường pending tại
[API_CONTRACT_EXAMPLES.md](API_CONTRACT_EXAMPLES.md). Nhật/Dương cần review contract,
empty/error/progress/null UI, session và persistence trước khi chốt task.

## Kết quả lịch sử trước merge develop — 2026-10-23

Lệnh PowerShell thực chạy từ root checkout (thư mục tạm nằm ngoài OneDrive):

```powershell
$giraRun = 'C:/Users/PC/Documents/Codex/2026-10-23/sprint-planning-and-capacity-review-create/work/network-' + [guid]::NewGuid().ToString('N')
New-Item -ItemType Directory -Path $giraRun -Force | Out-Null
$env:TEMP = $giraRun
$env:TMP = $giraRun
$env:PYTHONDONTWRITEBYTECODE = '1'
& '.\.venv\Scripts\python.exe' -m pytest backend/tests -q "--basetemp=$giraRun/pytest" -p no:cacheprovider --tb=short
```

Kết quả: **40 passed, 1 warning in 41.24s**, exit 0.
Gồm 27 model/contract, 6 route (bao gồm hai chiều đổi trạng thái dirty),
3 HTTP process integration và 4 regression Git collector.
Warning là StarletteDeprecationWarning của HTTPX TestClient adapter.
Lần kiểm tra này cần cấp quyền mạng cho socket loopback trong sandbox;
trước khi cấp quyền, TestClient bị kẹt ở socketpair của asyncio, không phải assertion API.
Không dùng các lần chạy bị dừng làm bằng chứng pass.

Bốn ca bổ sung:
- Sạch → dirty: không reuse snapshot sạch; tạo scan mới có warning.
- Dirty → sạch: không reuse snapshot dirty; report lịch sử không bị sửa.
- Trước merge: rename chỉ đếm tên hiện tại. Sau merge: test này được cập nhật để giữ lịch sử tên cũ, không tăng churn cho rename thuần.
- Tên file có khoảng trắng và Unicode: đọc đúng nhờ UTF-8 và NUL-delimited Git output.

Path cấm dấu ':' trong JSON Schema/Pydantic; status dùng AwareDatetime và từ chối
processed_files vượt total_files. Script `python -m backend.generate_contract_fixtures`
tái sinh fixture/schema; thay đổi lần này không đổi schema hoặc JSON wire format.
Function vẫn design-only, report HTTP vẫn functions=null/risk_score=null.

FE TypeScript chưa có trong checkout này. Review Nhật–Dương, baseline/policy nhãn
và nghiệm thu của Tú/Phụng vẫn pending, chưa đánh dấu Done.


## Kiểm chứng merge develop vào feature/sprint1-backend — 2026-10-23

- HEAD trước merge: 34595d1; origin/develop: f964808. Working tree sạch trước merge.
- Merge --no-commit --no-ff; chưa tạo commit hoặc push.
- Giữ scanner bytes/NUL, môi trường Git hạn chế, rename -M50% của develop;
  nối HTTP engine, reuse/dirty, feature/result schemas và fixture của feature.
- Đồng bộ repository UUID, SHA-1/SHA-256, structured warning, nullable error request_id,
  status_url/result_url; giữ kiểm tra timezone và processed_files <= total_files.
- Git fixture pin core.autocrlf=false và ghi LF để không báo dirty giả khi scanner
  chủ động bỏ qua cấu hình Git global. Không giảm assertion hoặc bỏ test lỗi.
- Thêm test API cho rename Unicode + binary warning, kiểm tra cả status/result.
- Lệnh: `.venv\Scripts\python.exe -m pytest backend/tests -q --basetemp=<thư-mục-mới>/pytest -p no:cacheprovider --tb=short`.
  TEMP/TMP đặt vào thư mục mới ngoài checkout/OneDrive; socket loopback được phép.
- Kết quả thực tế: **59 passed, 1 skipped, 1 warning in 55.29s**, exit 0.
- Skip: symlink cần quyền Windows. Warning: StarletteDeprecationWarning HTTPX adapter.
- Không có extension/package.json trong checkout; chưa có build/test FE.
- Các số 40 passed phía trên là lịch sử trước merge, không phải kết quả hiện tại.
- Thay đổi JSON chưa phát hành vẫn dùng API v1/draft; FE cần tải lại fixture/schema
  và review trước khi sử dụng. Không khẳng định tương thích với JSON cũ.

## Extension Sprint 1 — tasks 1.17 và 1.18 — 2026-10-24

Implementation date: 2026-10-24.

Source baseline: user-provided GIRA.zip, extracted into the current workspace without Git metadata, virtual environments or temporary test files. The original ZIP is unchanged.

### Implemented

- **1.17:** TypeScript extension in `extension/`, manifest contributing `gira.scan`, strict compiler configuration, dependency lockfile, root VS Code launch/build tasks.
- **1.18:** `GIRA: Scan` registered on activation; folder selection; local backend-fixture responses; accepted/running/completed progress; clearly labeled stub report; null risk/function values remain unavailable; empty and worker-failure demo scenarios.
- Duplicate scans are guarded. A failure preserves the previous successful report. The next Scan can run after a failure. Multi-root picker cancellation exits without running a scan.

### Verification

`npm --prefix extension test` compiled successfully and passed **5 tests** on 2026-10-24 using Node.js 22.16.0:

1. Success lifecycle, unknown running progress, fixture parity and unavailable ML/function values.
2. Empty response, matching zero completed counts and empty report state.
3. Failed worker lifecycle and rejected result.
4. HTML escaping for workspace/file/warning text and explicit stub labeling.
5. Command registration and behavior through a mocked VS Code API: no workspace, success, repeated Scan, failure, recovery, multi-root cancellation and selection.

These checks do not launch a real VS Code Extension Development Host. Manual UI acceptance remains to be performed by following `extension/README.md`. Backend tests were not rerun; backend source was not changed. The backend sections above describe the earlier snapshot before this extension was added.

### Scope and acceptance

This is a local stub demo. It does not call FastAPI, scan Git, calculate risk scores, implement AST/function analysis or persist reports. Task 1.19 Git root detection is outside these changes. Team review and backlog acceptance are still pending; the supplied spreadsheet has not been changed.
