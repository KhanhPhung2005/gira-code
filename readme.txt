======================================================================
GIRA - Git History-Based Defect Prediction with VS Code Integration
Nhóm C1SE.74 - Đại học Duy Tân, Trường Quốc tế (CMU-SE 450)
Phiên bản: 0.5.5
Mã nguồn:  https://github.com/KhanhPhung2005/gira-code
======================================================================

MỤC LỤC
  1. Giới thiệu
  2. Cấu trúc thư mục
  3. Yêu cầu phần mềm
  4. Cách A: cài và chạy nhanh (dành cho người dùng)
  5. Cách B: build từ mã nguồn rồi cài
  6. Sử dụng chương trình
  7. Cấu hình
  8. Chạy backend bằng tay (không bắt buộc)
  9. Chạy kiểm thử
 10. Triển khai dịch vụ AI miễn phí (không bắt buộc)
 11. Lỗi thường gặp
 12. Giới hạn


1. GIỚI THIỆU
----------------------------------------------------------------------
GIRA là extension của VS Code. GIRA đọc lịch sử Git và mã nguồn của một
repository Python, rồi cho biết nên review file nào trước.

Chương trình gồm 3 phần:
  - Extension (TypeScript): chạy trong VS Code, tự bật backend.
  - Dashboard (React): giao diện 7 tab trong VS Code.
  - Backend (Python, FastAPI, SQLite): chạy trên máy người dùng tại
    127.0.0.1:8765.

Không cần cài database server: SQLite có sẵn trong Python, và file dữ
liệu được tạo tự động.


2. CẤU TRÚC THƯ MỤC
----------------------------------------------------------------------
  backend/    Backend Python: đọc Git, tính chỉ số, API, SQLite, ML
  extension/  Extension VS Code (TypeScript)
  frontend/   Dashboard (React + Vite)
  ai-proxy/   Dịch vụ AI miễn phí trên Cloudflare (không bắt buộc)
  tools/      Script đóng gói file .vsix và script kiểm tra
  docker/     Kiểm tra cài đặt trên máy sạch (không bắt buộc)
  docs/       Tài liệu và hướng dẫn chi tiết


3. YÊU CẦU PHẦN MỀM
----------------------------------------------------------------------
Để dùng GIRA:
  - Windows 10/11 (nhóm kiểm thử chủ yếu trên Windows)
  - Visual Studio Code 1.85 trở lên
  - Git
  - Python 3.12 trở lên
  - Internet cho lần chạy đầu tiên (để tải thư viện Python)

Để build từ mã nguồn, cần thêm:
  - Node.js 24 (kèm npm)

Kiểm tra trong PowerShell:
  git --version
  py -3 --version
  node --version
  npm --version


4. CÁCH A: CÀI VÀ CHẠY NHANH (DÀNH CHO NGƯỜI DÙNG)
----------------------------------------------------------------------
  Bước 1. Mở VS Code, bấm Ctrl+Shift+X để mở mục Extensions.
  Bước 2. Tìm: gira-c1se74.gira-git-analysis
  Bước 3. Bấm Install, rồi làm tiếp theo mục 6.

Bản trên Marketplace có thể cũ hơn mã nguồn này. Để chạy đúng phiên bản
của mã nguồn, dùng Cách B.


5. CÁCH B: BUILD TỪ MÃ NGUỒN RỒI CÀI
----------------------------------------------------------------------
Mở PowerShell và chạy lần lượt:

  Bước 1. Lấy mã nguồn (bỏ qua nếu đã giải nén file .rar):
    git clone https://github.com/KhanhPhung2005/gira-code.git

  Bước 2. Vào thư mục mã nguồn (thư mục chứa file readme.txt này):
    cd gira-code

  Bước 3. Cài thư viện cho dashboard và extension:
    npm ci --prefix frontend
    npm ci --prefix extension

  Bước 4. Build và đóng gói thành file .vsix:
    py -3 tools/build_connected_vsix.py --out dist/gira.vsix

  Bước 5. Cài vào VS Code:
    code --install-extension dist/gira.vsix --force

    Nếu PowerShell không nhận lệnh "code": trong VS Code, mở Extensions,
    bấm dấu "...", chọn "Install from VSIX..." rồi chọn dist/gira.vsix.

  Bước 6. Tải lại VS Code: Ctrl+Shift+P, chọn "Developer: Reload Window".

Không cần cài thư viện Python bằng tay. Lần chạy đầu tiên, GIRA tự tạo
môi trường Python riêng và cài đúng các phiên bản đã kiểm thử.


6. SỬ DỤNG CHƯƠNG TRÌNH
----------------------------------------------------------------------
  Bước 1. Trong VS Code, chọn File > Open Folder và mở một repository Git
          có mã Python, có ít nhất 1 commit. Thư mục tải về dạng ZIP
          không có lịch sử Git nên không quét được.
  Bước 2. Bấm biểu tượng GIRA ở thanh bên trái.
          Lần đầu mất khoảng 20-60 giây để cài thư viện.
          Xem tiến trình ở: Output > GIRA Backend.
  Bước 3. Đợi thanh trạng thái hiện "BE: Connected".
  Bước 4. Bấm Scan (hoặc Ctrl+Shift+P, chọn "GIRA: Scan").
          Chọn thư mục đang mở, hoặc dán địa chỉ một repository GitHub
          công khai, ví dụ: https://github.com/pallets/jinja
  Bước 5. Xem kết quả trong dashboard: thứ tự file cần review, Code
          Health, hotspot, cảnh báo mã và cảnh báo bảo mật.
  Bước 6. Xuất báo cáo: Ctrl+Shift+P, chọn "GIRA: Export CSV Report".

GIRA phân tích một commit (mặc định là HEAD). Thay đổi chưa commit sẽ
không được phân tích.

Gợi ý sửa bằng AI (không bắt buộc): bấm "GIRA AI: suggest fixes" phía trên
một hàm phức tạp, rồi xác nhận. Chỉ mã của hàm đó và các chỉ số GIRA của
nó được gửi đi. Mỗi bản cài được dùng miễn phí 20 lần mỗi ngày. Muốn dùng
key riêng: chạy lệnh "GIRA: Set DeepSeek API Key".


7. CẤU HÌNH
----------------------------------------------------------------------
Mở Settings (Ctrl+,) và tìm "gira". Giá trị mặc định dùng được ngay.

  gira.backend.autoStart           true     Tự bật backend
  gira.pythonPath                  (trống)  Đường dẫn python.exe; để
                                            trống thì GIRA tự tìm
  gira.revision                    HEAD     Commit hoặc nhánh cần quét
  gira.serviceUrl                  http://127.0.0.1:8765
                                            Địa chỉ backend
  gira.complexityWarningThreshold  15       Ngưỡng cảnh báo hàm phức tạp
  gira.security.enabled            true     Kiểm tra bảo mật sau khi quét
  gira.ai.codeLens                 true     Hiện nút gợi ý sửa bằng AI
  gira.scanTimeoutMs               120000   Thời gian chờ quét (ms)

Dữ liệu quét nằm ngoài repository, mỗi repository một file SQLite, tại:
  %LOCALAPPDATA%\GIRA\sprint2

Không ghi API key hoặc mật khẩu vào mã nguồn. GIRA lưu key trong
SecretStorage của VS Code.


8. CHẠY BACKEND BẰNG TAY (KHÔNG BẮT BUỘC)
----------------------------------------------------------------------
Bình thường extension tự bật backend. Chỉ làm mục này khi muốn chạy hoặc
kiểm tra riêng backend. Chạy trong PowerShell, tại thư mục mã nguồn:

    py -3 -m venv .venv
    .\.venv\Scripts\python.exe -m pip install -r requirements.lock.txt
    $env:GIRA_SESSION_TOKEN = "token-tu-dat"
    .\.venv\Scripts\python.exe -m backend.sprint2_api --repository "D:\duong-dan\repo-can-quet" --port 8765

Mở một cửa sổ PowerShell khác để kiểm tra:

    Invoke-RestMethod http://127.0.0.1:8765/api/v1/health -Headers @{ Authorization = "Bearer token-tu-dat" }

Nếu backend chạy đúng, kết quả có dòng status là "ready".

Để extension dùng backend này: đặt gira.backend.autoStart = false, rồi
chạy lệnh "GIRA: Set Session Token" và nhập đúng token ở trên. Thư mục mở
trong VS Code phải là repository đã truyền vào --repository.
Bấm Ctrl+C để dừng backend.


9. CHẠY KIỂM THỬ
----------------------------------------------------------------------
Backend (sau khi đã tạo .venv ở mục 8):
    .\.venv\Scripts\python.exe -m pip install httpx==0.28.1
    .\.venv\Scripts\python.exe -m pytest backend/tests -q

Extension (sau bước 3 của mục 5):
    npm --prefix frontend run build:extension
    npm --prefix extension test

GitHub Actions tự chạy các kiểm thử này khi push vào main hoặc develop,
hoặc khi mở pull request vào hai nhánh đó.


10. TRIỂN KHAI DỊCH VỤ AI MIỄN PHÍ (KHÔNG BẮT BUỘC)
----------------------------------------------------------------------
Nhóm đã triển khai sẵn dịch vụ này, người dùng không cần làm gì.
Muốn tự triển khai bản riêng trên Cloudflare Workers, xem hướng dẫn từng
bước trong ai-proxy/README.md, rồi đặt địa chỉ mới vào gira.ai.proxyUrl.


11. LỖI THƯỜNG GẶP
----------------------------------------------------------------------
  - Không tìm thấy Python: cài Python 3.12 trở lên, hoặc đặt
    gira.pythonPath tới file python.exe.
  - Lần đầu chạy bị lỗi: kiểm tra Internet, xem Output > GIRA Backend,
    rồi chạy lệnh "GIRA: Restart Backend".
  - Cổng 8765 đang bận: đóng cửa sổ VS Code khác đang dùng GIRA, hoặc đổi
    cổng trong gira.serviceUrl.
  - Báo thư mục không phải Git repository: mở thư mục được tạo bằng
    "git clone" và có ít nhất 1 commit.
  - Quét quá lâu hoặc vượt giới hạn: chọn repository nhỏ hơn (xem mục 12).


12. GIỚI HẠN
----------------------------------------------------------------------
  - Chỉ phân tích file Python (.py).
  - Chỉ hỗ trợ repository trên máy và repository GitHub công khai.
  - Tối đa 10.000 commit, 2.000 file Python và 120 giây cho mỗi lần quét.
  - Kết quả là thứ tự ưu tiên review, không khẳng định file có lỗi.
