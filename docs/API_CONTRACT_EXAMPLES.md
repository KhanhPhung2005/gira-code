# Ví dụ hợp đồng Scan API (bản nháp để BE/FE review)

Nguồn thiết kế: `GIRA_Tai_lieu_2026-10-12_da_sua/05_API_va_contracts.md` trong workspace Capstone. Đây là ví dụ cho HTTP API dự kiến; các endpoint HTTP chưa được viết.

## Phiên bản và phạm vi hiện tại

- Phiên bản đường dẫn API: `/api/v1`.
- JSON của CLI Git metrics hiện có `schema_version: "git-metrics-demo-2"`. Đây là dữ liệu đầu vào thử nghiệm, chưa phải report chấm điểm bằng model.
- Report sau này có `result_schema_version` riêng. Giá trị cụ thể và nội dung đầy đủ cần BE/FE thống nhất trước khi triển khai.

## Revision hợp lệ: tạo scan mới

Gửi `POST /api/v1/scans` kèm session bearer token và `X-Request-ID` dạng UUID:

```json
{
  "repository_id": "5f1c2b1a-7c3e-4a5b-9d10-0a1b2c3d4e5f",
  "revision": "HEAD",
  "model_id": "model-demo",
  "configuration_id": "python-mvp-v1",
  "reuse_completed": false
}
```

Sau khi server đổi `HEAD` thành full commit SHA và kiểm đầu vào thành công, trả HTTP **202**:

```json
{
  "scan_id": "d3a29b0f-2ea6-4c38-a497-30c87e441e64",
  "status": "accepted",
  "reused": false,
  "full_commit_hash": "24d0dac9862718b7024ea27a9b886069c7b00dd8",
  "status_url": "/api/v1/scans/d3a29b0f-2ea6-4c38-a497-30c87e441e64"
}
```

SHA và các ID trên là ví dụ; `repository_id` là UUID do bước đăng ký repository trả về, và `model-demo` chưa phải tài nguyên đã đăng ký thật. `reuse_completed` mặc định `true` nếu bỏ qua. `revision` chỉ nhận tên ref thông thường: chuỗi dạng option như `--upload-pack=...`, có khoảng trắng hoặc `..` bị từ chối với HTTP 422. `accepted` chỉ có nghĩa job đã được tạo, chưa có nghĩa đã phân tích hoặc chấm điểm xong.

## Revision sai: từ chối trước khi tạo job

Nếu `revision` là `khong-co-commit`, server phải từ chối trước khi tạo job. Phản hồi HTTP **422** dự kiến:

```json
{
  "error": {
    "code": "REVISION_INVALID",
    "message": "The requested Git revision does not exist.",
    "request_id": "79fe197c-9955-4429-a706-b81330d29a07",
    "retryable": false,
    "details": {}
  }
}
```

CLI hiện trả exit code khác 0 và không xuất JSON thành công cho revision này. Đây là bằng chứng cho việc kiểm Git; ánh xạ sang HTTP 422 vẫn cần code và integration test. Nội dung lỗi không được chứa source code, token, stack trace hoặc đường dẫn cá nhân.

## Dùng lại scan đã hoàn tất

Nếu `reuse_completed` là `true` và đã có scan hoàn tất cùng revision, model, schema và cấu hình, server trả HTTP **200** thay vì 202:

```json
{
  "scan_id": "d3a29b0f-2ea6-4c38-a497-30c87e441e64",
  "status": "completed",
  "reused": true,
  "full_commit_hash": "24d0dac9862718b7024ea27a9b886069c7b00dd8",
  "status_url": "/api/v1/scans/d3a29b0f-2ea6-4c38-a497-30c87e441e64",
  "result_url": "/api/v1/scans/d3a29b0f-2ea6-4c38-a497-30c87e441e64/result"
}
```

Với scan mới, `reused` là `false`, `status` là `accepted` và không có `result_url`.

## Scan thất bại hoặc quá hạn

`GET /api/v1/scans/{scan_id}` trả `error` khi `status` là `failed` hoặc `timed_out`, và chỉ khi đó:

```json
{
  "scan_id": "d3a29b0f-2ea6-4c38-a497-30c87e441e64",
  "status": "timed_out",
  "phase": "history",
  "processed_files": 32,
  "warnings": [],
  "error": {
    "code": "SCAN_TIMEOUT",
    "message": "The scan exceeded its time limit.",
    "request_id": null,
    "retryable": true,
    "details": {}
  }
}
```

`request_id` là `null` khi lỗi xảy ra trước khi đọc được `X-Request-ID` hợp lệ. `details` chỉ chứa giá trị không nhạy cảm (có thể là số hoặc danh sách). `warnings` là danh sách đối tượng `{code, severity, scope, message, ...}`, không phải chuỗi tự do.

## Quyết định cần review trước khi hoàn thành CK-032

- BE/FE xác nhận các trường request, 202, status, error và giá trị chính xác của `result_schema_version`.
- `failed`/`timed_out` hiện chứa `error` (đã thêm trong contract); cần BE/FE xác nhận. `GET /result` không được giả thành công.
- Chốt cấu trúc manifest đầu tiên khi model và report được triển khai.
