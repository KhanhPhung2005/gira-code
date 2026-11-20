> Cập nhật 10/11/2026: VSIX 0.2.4 có GIRA Inspector trong sidebar và dashboard React nối với `backend.sprint2_api` qua extension host. Token chỉ lưu trong VS Code SecretStorage; webview không gọi BE trực tiếp. Scan mặc định lấy Git/Python metrics thật, function pages và, nếu BE bật `--pilot-model`, điểm pilot riêng có nhãn chưa kiểm định. `risk_score` chính thức vẫn để trống.

## Chạy dashboard nối BE

1. Mở Git root Python cần quét trong VS Code. Chạy BE tại cùng máy với `GIRA_SESSION_TOKEN` và `python -m backend.sprint2_api --repository <đúng-Git-root>`; nếu muốn xem điểm pilot, thêm `--pilot-model <đường-dẫn-joblib-đã-train>`.
2. Cài `D:\CAPSTONE\outputs\gira-0.2.4-inspector.vsix` bằng Extensions → `...` → Install from VSIX. Khởi động lại cửa sổ VS Code nếu extension đang chạy bản cũ.
3. Chọn biểu tượng GIRA ở Activity Bar → **Mở bảng điều khiển**. Nhập token qua nút **Nhập session token**, sau đó bấm **Quét repository**. Token phải là cùng giá trị BE dùng lúc khởi động.
4. Dashboard hiển thị commit SHA, file metrics, hàm Python và cảnh báo từ BE. Nếu có pilot score, bảng ghi rõ đây là điểm thử chưa kiểm định. Bấm **Inspect** để xem mã nguồn của đúng commit đã quét.

Thanh trạng thái dưới cùng của VS Code có `GIRA: Sẵn sàng` và `BE: ...`. BE chỉ hiện `Đã kết nối` sau khi health trả đúng engine với token đã lưu; trạng thái được kiểm lại mỗi 15 giây. Nếu không thấy thanh dưới cùng, bật **View → Appearance → Status Bar**. Màu thanh do VS Code/theme quyết định.

Sidebar **GIRA Inspector** có 5 mục điều hướng như UI tham chiếu. Màn **Setup & Scan** trong editor lấy branch, SHA, shallow clone, exclusions và cảnh báo từ BE trước khi quét. Các con số demo về XGBoost/cache hit/fault simulator trong ảnh thiết kế không được đưa vào bản chạy thật khi chưa có nguồn dữ liệu tương ứng.

Build lại từ source: `npm --prefix extension run compile`, `npm --prefix frontend run build:extension`, rồi `python tools/build_connected_vsix.py` từ repo root. Script ghi VSIX trong `../outputs/` và không sửa VSIX 0.2.0 gốc.

Các bước prototype cũ bên dưới vẫn có thể dùng để thử giao diện báo cáo HTML; dashboard mới dùng API v1 của `backend.sprint2_api`.

# GIRA extension — Sprint 2 (2.20 và 2.21)

## Backend Sprint 2 hoàn chỉnh — 29/10/2026

Extension mặc định `gira.apiVersion = v1`. Chạy `python -m backend.sprint2_api --repository <git-root>` sau khi đặt `GIRA_SESSION_TOKEN`. Báo cáo có file features, missing flags và hàm Python/complexity thật; API v1 dùng SQLite; function lấy từ endpoint riêng có phân trang. Chưa có điểm ML.

Xem [hướng dẫn đầy đủ tiếng Việt](../docs/SPRINT2_NHAT_GUIDE_VI.md) để cài đặt, demo, nghiệm thu và đưa vào develop.

Các mục bên dưới mô tả prototype cũ: khi chạy `backend.api`, đặt `gira.apiVersion = v1`. Sprint 1 demo vẫn dùng được với `gira.mode = stub`.

## Chạy backend

Mở terminal tại thư mục gốc project (chứa `backend` và `extension`):

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-api-test.lock.txt
$env:GIRA_SESSION_TOKEN = [guid]::NewGuid().ToString('N')
$env:GIRA_SESSION_TOKEN | Set-Clipboard
.\.venv\Scripts\python.exe -m backend.api --repository . --port 8765
```

Lệnh trên sao chép token vào clipboard để dán vào hộp nhập bảo mật của extension. Giữ terminal backend mở. Có thể thay `--repository .` bằng đường dẫn Git root khác; phải mở đúng Git root đó trong cửa sổ thử extension. Repository cần có commit để quét `HEAD`.

## Chạy extension

Trong terminal thứ hai tại project root:

```powershell
npm --prefix extension ci
npm --prefix extension run compile
```

1. Mở project root trong VS Code, nhấn F5, chọn **Run GIRA Extension (Sprint 2 Service)**.
2. Trong Extension Development Host, mở **đúng Git root backend đang phục vụ**, và chỉ trust workspace nếu bạn tin cậy nội dung.
3. Ctrl+Shift+P → **GIRA: Scan**. Lần đầu, dán session token vào hộp nhập. Token lưu trong SecretStorage của VS Code theo endpoint, không lưu trong settings hoặc log.
4. Quan sát kiểm tra kết nối/repository, trạng thái quét và tab **GIRA — Kết quả Git**.
5. Khi backend đổi token, chạy **GIRA: Set Session Token** để cập nhật.

Backend phải chạy cùng môi trường với extension host. Sprint này hỗ trợ thư mục local; không hỗ trợ remote/virtual workspace hoặc tự khởi động/dừng Python. Nếu chọn thư mục con hoặc repo khác, extension báo repository mismatch; mở đúng root để tiếp tục.

## Cấu hình

| Setting | Mặc định | Tác dụng |
| --- | --- | --- |
| `gira.mode` | `service` | `service` gọi backend thật; `stub` demo dữ liệu Sprint 1. |
| `gira.serviceUrl` | `http://127.0.0.1:8765` | User/machine setting, chỉ chấp nhận IPv4 loopback HTTP, không chứa token/path/query. |
| `gira.revision` | `HEAD` | Commit/ref cần phân tích. |
| `gira.requestTimeoutMs` | `10000` | Thời gian chờ mỗi HTTP request. |
| `gira.scanTimeoutMs` | `120000` | Tổng thời gian chờ kết quả. |
| `gira.stubScenario` | `success` | Chỉ cho stub: `success`, `empty`, `failure`. |

## Hành vi và giới hạn

### Dashboard UI 0.2.2

- Mở **GIRA: Mở Bảng Điều Khiển**, nhập token của `backend.sprint2_api`, rồi quét. Analysis Report xếp file theo churn và hàm theo độ phức tạp thô; cả hai là số liệu quan sát, không phải xác suất lỗi. Pilot ML, nếu bật, luôn có nhãn chưa kiểm định.
- Tab **Code & Inspection** gọi `GET /api/v1/scans/{scan_id}/source?path=...` qua extension host. BE chỉ trả blob Python đã có trong scan hoàn tất, giới hạn 256 KiB, gắn scan ID và SHA; webview không nhận token. Nút **Mở** đưa tới file hiện tại trong VS Code, có thể khác commit đã quét.
- **Diagnostics** hiển thị schema, trạng thái history và warnings của báo cáo. Backend hiện không cung cấp tiến độ chi tiết từng bước, cache hit, test coverage, hay điểm risk ML chính thức; giao diện không tạo những số đó.
- Backend cần chạy `python -m backend.sprint2_api --repository <Git root>` cùng mã nguồn phiên bản này. Dùng `gira.apiVersion=v1` để có function pages và source preview.

- Luồng API: health → repository → submit → polling status → result. Backend xác nhận revision khi submit.
- So sánh Git root backend với đường dẫn workspace đã chuẩn hóa trước khi gửi scan; repository_id lấy từ dịch vụ.
- `accepted`/`running`/`completed`/`failed` hiển thị theo backend. `timed_out` được client xử lý nếu nhận được, nhưng backend hiện chưa có scheduler phát trạng thái này.
- Tiến trình null dùng thông báo đang quét, không tạo phần trăm giả. Chỉ hiển thị số file hoặc phần trăm khi backend cung cấp.
- Dirty working tree: báo cáo chỉ tính commit đã chọn; thay đổi chưa commit bị loại khỏi metrics.
- Bấm Cancel là **dừng chờ kết quả**, không hủy worker backend. Tắt extension cũng dừng polling.
- Scan thất bại/hủy giữ báo cáo trước với nhãn rõ là kết quả cũ. Quét lại được sau lỗi. Kết quả rỗng có thông báo riêng.
- Token sai, backend tắt, repo sai, revision sai, scan bị mất hoặc phản hồi sai contract đều có thông báo; không tự chuyển sang dữ liệu giả lập.
- Nếu backend cũ không có `/api/v1/repository`, cập nhật backend cùng phiên bản này.

## Kiểm thử

```powershell
npm --prefix extension test
.\.venv\Scripts\python.exe -m pytest backend/tests -q
```

Bộ Node gồm fixture tests, HTTP server test và mock VS Code API. Bộ Python có test gọi client TypeScript đã build đến Uvicorn/Git thật (`test_extension_service.py`); test này skip nếu chưa có Node hoặc chưa build extension. Thư mục tạm của pytest phải nằm ngoài Git repo khi kiểm tra non-Git.

Kiểm thử UI thủ công: mở Scan thật, kiểm tra bảng file/commit, chạy lại để reuse, thay đổi file chưa commit, thử revision sai, tắt backend, đổi token sai, chọn repo khác, kiểm tra Cancel và kết quả rỗng. Kiểm thử tự động không thay thế nghiệm thu giao diện Extension Development Host.

Nhật ký từng đợt code và kết quả: `docs/GIRA_WORKLOG.md`.

Tham khảo API SecretStorage/cancellation của [VS Code](https://code.visualstudio.com/api/references/vscode-api).

## Quét từ URL GitHub

Chạy backend Sprint 2 có session token như hướng dẫn ở trên. Trong VS Code, chạy
GIRA: Scan, chọn GitHub URL, dán URL repo public dạng
https://github.com/pallets/jinja và nhấn Enter.

Backend tải toàn bộ lịch sử vào thư mục github cạnh SQLite của dịch vụ.
Mỗi lượt nhập URL tạo một bản tải riêng để chốt HEAD hiện tại. Bộ quét đọc Git blobs
và không chạy mã của repo đích. Kết quả vẫn có SHA, feature và danh sách function.

Bản này hỗ trợ GitHub public qua HTTPS. Thời hạn tải là 90 giây; extension dành thêm
100 giây cho bước nhập URL trước thời hạn quét được cấu hình. Bấm Cancel dừng chờ ở
extension; tác vụ backend đã bắt đầu có thể tiếp tục tới thời hạn. Các bản tải được
giữ trên máy backend để truy vết và có thể dọn khi đã dừng dịch vụ.

## Code warnings
Run GIRA: Show Code Warnings after a real scan. Yellow marks complex functions for review; red marks syntax errors under the backend Python runtime. Navigation opens read-only pinned source. Local markers are hidden when edited content differs. See docs/CODE_WARNINGS_GUIDE.md for configuration and acceptance checks.
