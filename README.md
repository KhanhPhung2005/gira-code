# GIRA

**Git History-Based Defect Prediction with VS Code Integration** · phiên bản 0.5.5 · nhóm C1SE.74, Đại học Duy Tân

GIRA là extension của VS Code. GIRA đọc lịch sử Git và mã nguồn của một repository Python, rồi cho biết nên review file nào trước. Mọi phân tích chạy trên máy của bạn.

Hướng dẫn đầy đủ (cấu hình, lỗi thường gặp, giới hạn): [readme.txt](readme.txt).

## Yêu cầu

- VS Code 1.85 trở lên
- Git
- Python 3.12 trở lên
- Internet cho lần chạy đầu tiên
- Node.js 24, chỉ khi build từ mã nguồn

## Cài đặt

**Cách nhanh:** trong VS Code, mở Extensions, tìm `gira-c1se74.gira-git-analysis` rồi bấm **Install**. Bản này có thể cũ hơn mã nguồn.

**Từ mã nguồn** (PowerShell):

```powershell
git clone https://github.com/KhanhPhung2005/gira-code.git
cd gira-code
npm ci --prefix frontend
npm ci --prefix extension
py -3 tools/build_connected_vsix.py --out dist/gira.vsix
code --install-extension dist/gira.vsix --force
```

Sau đó tải lại VS Code: `Ctrl+Shift+P` → **Developer: Reload Window**.

Không cần cài thư viện Python hay database bằng tay. GIRA tự làm ở lần chạy đầu tiên.

## Chạy

1. Mở một repository Git có mã Python (**File → Open Folder**).
2. Bấm biểu tượng **GIRA** ở thanh bên trái. Đợi thanh trạng thái hiện **BE: Connected** (lần đầu khoảng 20–60 giây).
3. Bấm **Scan**. Chọn thư mục đang mở hoặc dán địa chỉ một repository GitHub công khai.
4. Xem kết quả trong dashboard. Xuất báo cáo bằng lệnh **GIRA: Export CSV Report**.

Nếu có lỗi, xem **Output → GIRA Backend**.

## Cấu trúc mã nguồn

| Thư mục | Nội dung |
|---|---|
| `backend/` | Python, FastAPI, SQLite: đọc Git, tính chỉ số, API, mô hình ML |
| `extension/` | Extension VS Code (TypeScript) |
| `frontend/` | Dashboard (React, Vite) |
| `ai-proxy/` | Dịch vụ AI miễn phí trên Cloudflare Workers (không bắt buộc) |
| `tools/`, `docker/` | Đóng gói `.vsix` và kiểm tra cài đặt |
| `docs/` | Tài liệu chi tiết |

## Kiểm thử

Backend:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.lock.txt httpx==0.28.1
.\.venv\Scripts\python.exe -m pytest backend/tests -q
```

Extension (sau khi đã chạy hai lệnh `npm ci`):

```powershell
npm --prefix frontend run build:extension
npm --prefix extension test
```

GitHub Actions chạy các kiểm thử này cho mỗi lần push hoặc pull request vào `main` và `develop`.

## Tài liệu thêm

- [Tính năng, lệnh và thiết lập của extension](extension/README.md)
- [Lịch sử phiên bản](extension/CHANGELOG.md)
- [Cách tính Code Health](docs/CODE_HEALTH_GUIDE_VI.md)
- [Xếp hạng ML](docs/ML_RANKING_GUIDE_VI.md) và [quy trình xây dựng ML](docs/QUY_TRINH_XAY_DUNG_ML_GIRA_VI.md)
- [Triển khai dịch vụ AI](ai-proxy/README.md)

## Giấy phép

[MIT](extension/LICENSE)
