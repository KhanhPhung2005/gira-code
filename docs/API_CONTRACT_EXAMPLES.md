# Ví dụ hợp đồng Scan API (bản nháp để BE/FE review)

Nguồn thiết kế: `GIRA_Tai_lieu_2026-10-12_da_sua/05_API_va_contracts.md` trong workspace Capstone. Đây là ví dụ cho HTTP API dự kiến; các endpoint HTTP chưa được viết.

## Phiên bản và phạm vi hiện tại

- Phiên bản đường dẫn API: `/api/v1`.
- JSON của CLI Git metrics hiện có `schema_version: "git-metrics-demo-1"`. Đây là dữ liệu đầu vào thử nghiệm, chưa phải report chấm điểm bằng model.
- Report sau này có `result_schema_version` riêng. Giá trị cụ thể và nội dung đầy đủ cần BE/FE thống nhất trước khi triển khai.

## Revision hợp lệ: tạo scan mới

Gửi `POST /api/v1/scans` kèm session bearer token và `X-Request-ID` dạng UUID:

```json
{
  "repository_id": "repo-demo",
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

SHA và các ID trên là ví dụ; `repo-demo` và `model-demo` chưa phải tài nguyên đã đăng ký thật. `accepted` chỉ có nghĩa job đã được tạo, chưa có nghĩa đã phân tích hoặc chấm điểm xong.

## Report đã có: dùng lại kết quả hoàn thành

Nếu request gửi `reuse_completed: true` và Backend tìm được report hoàn thành phù hợp với cùng repo, commit, model và cấu hình, Backend trả HTTP **200**:

```json
{
  "scan_id": "d3a29b0f-2ea6-4c38-a497-30c87e441e64",
  "status": "completed",
  "reused": true,
  "full_commit_hash": "24d0dac9862718b7024ea27a9b886069c7b00dd8",
  "result_url": "/api/v1/scans/d3a29b0f-2ea6-4c38-a497-30c87e441e64/result"
}
```

Phản hồi này trỏ đến report đã hoàn thành; Backend không tạo job scan mới. Các ID và SHA chỉ là ví dụ, endpoint HTTP chưa được triển khai.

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

## Quyết định cần review trước khi hoàn thành CK-032

- BE/FE xác nhận các trường request, 202, status, error và giá trị chính xác của `result_schema_version`.
- Chốt cách status `failed`/`timed_out` chứa mã lỗi; `GET /result` không được giả thành công.
- Chốt cấu trúc manifest đầu tiên khi model và report được triển khai.
