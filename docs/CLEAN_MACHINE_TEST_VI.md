# Thử GIRA trên máy sạch bằng máy ảo

> Cập nhật 01/12/2026, áp dụng cho bản 0.4.1. Mục đích: kiểm tra GIRA chạy được trên một máy **chưa từng có repo GIRA, `.venv` hay token của nhóm**, giống máy của người cài từ Marketplace. Đây là việc CK-020 (cài trên máy sạch) và cần làm **trước khi upload lên Marketplace**.

> **Muốn thử nhanh trước?** Xem mục 10: Docker kiểm tra phần dễ hỏng nhất (cài môi trường Python và backend) trong vài phút, nhưng chỉ trên Linux và không thay được lần thử trên VS Code desktop.

## 1. Vì sao phải dùng máy ảo

Máy của nhóm có sẵn mọi thứ: `.venv`, token cũ, backend tự chạy, thư viện đã cài. Vì vậy lỗi kiểu "thiếu Python", "không tạo được môi trường", "không tải được thư viện" sẽ **không lộ ra**. Máy ảo cho một máy trắng tinh. Chụp snapshot trước khi cài thì lần nào thử cũng sạch như mới.

## 2. Chọn loại máy ảo

Máy dùng **Windows 11 Home** thì **không có Windows Sandbox và Hyper-V**; hai tính năng này chỉ có từ bản Pro. Vì vậy dùng **VirtualBox** (miễn phí). Hai lựa chọn:

| Lựa chọn | Ưu điểm | Lưu ý |
|---|---|---|
| **A. Ubuntu 24.04** | Miễn phí hoàn toàn, nhẹ; thử luôn trên Linux (README đang ghi "Tested mainly on Windows") | Python 3.12 có sẵn nhưng **thiếu gói `venv`** (xem mục 4A) |
| **B. Windows 11** | Giống máy đa số người dùng | File ISO tải miễn phí từ Microsoft; chưa kích hoạt vẫn dùng thử được (có watermark) |

Nên làm **cả hai** nếu có thời gian; nếu chỉ làm một thì làm **B (Windows)** trước.

**Cấu hình máy thật tối thiểu:** RAM 8 GB (máy ảo dùng 4 GB), còn trống 40 GB ổ cứng, bật ảo hóa (Intel VT-x hoặc AMD-V) trong BIOS. Kiểm tra: Task Manager → Performance → CPU → dòng **Virtualization: Enabled**.

## 3. Tạo máy ảo

1. Tải và cài VirtualBox: https://www.virtualbox.org/wiki/Downloads (chọn *Windows hosts*).
2. Tải file ISO:
   - Ubuntu: https://ubuntu.com/download/desktop (bản 24.04 LTS);
   - Windows 11: https://www.microsoft.com/software-download/windows11 (mục *Download Windows 11 Disk Image (ISO)*).
3. VirtualBox → **New**:
   - Name: `GIRA-test-ubuntu` hoặc `GIRA-test-win11`;
   - ISO Image: chọn file vừa tải;
   - Base Memory: **4096 MB**, Processors: **2**;
   - Hard Disk: **40 GB** (Windows 11 cần 64 GB).
4. **Start**, cài hệ điều hành như bình thường (Ubuntu khoảng 15 phút, Windows khoảng 30 phút).
5. Cài **Guest Additions** để chép file và chỉnh màn hình: menu **Devices → Insert Guest Additions CD image**, rồi chạy trình cài trong máy ảo, khởi động lại.

## 4. Cài phần mềm cần thiết trong máy ảo

Chỉ cài **đúng những gì README yêu cầu**: VS Code, Git, Python 3.12+. **Không** clone repo GIRA, **không** cài thư viện Python nào khác.

### 4A. Ubuntu
Mở Terminal:
```bash
sudo apt update
sudo apt install -y git python3-venv
sudo snap install code --classic
python3 --version        # phải là 3.12 trở lên
```
> `python3-venv` là bắt buộc trên Ubuntu; thiếu gói này extension sẽ báo lỗi **VENV_FAILED**. Có thể thử **cả trường hợp thiếu** (bỏ `python3-venv` ở lần đầu) để xem thông báo lỗi có dễ hiểu không (TC-VM-09).

### 4B. Windows 11
1. Python: https://www.python.org/downloads/ → bản 3.12 trở lên. Ở màn hình đầu **tích "Add python.exe to PATH"**, giữ tích **"Use admin privileges when installing py.exe"** (để có lệnh `py`).
2. Git: https://git-scm.com/download/win → giữ mặc định.
3. VS Code: https://code.visualstudio.com/ → giữ mặc định.
4. Mở PowerShell mới, kiểm tra:
```powershell
py -3 --version
git --version
code --version
```

**Chụp snapshot ngay lúc này:** VirtualBox → máy ảo → **Snapshots → Take**, đặt tên `sach-truoc-GIRA`. Muốn thử lại từ đầu thì **Restore** snapshot này.

## 5. Đưa file VSIX vào máy ảo

Chọn một cách:
- **Thư mục chia sẻ:** VirtualBox → Settings → Shared Folders → thêm `D:\CAPSTONE\outputs`, tích *Auto-mount*. Trong máy ảo, file nằm ở `\\VBOXSVR\outputs` (Windows) hoặc `/media/sf_outputs` (Ubuntu; cần chạy `sudo adduser $USER vboxsf` rồi đăng nhập lại).
- **Tải từ GitHub Actions:** trong máy ảo, mở https://github.com/KhanhPhung2005/gira-code/actions, chọn lần chạy CI mới nhất trên `main`, kéo xuống **Artifacts → gira-vsix** (cần đăng nhập GitHub). Đây là bản build sạch trên máy chủ của GitHub, rất hợp để thử.

File cần thử: `gira-0.4.1-code-warnings.vsix`.

## 6. Cài GIRA

```powershell
code --install-extension <đường-dẫn>\gira-0.4.1-code-warnings.vsix
```
Hoặc trong VS Code: **Extensions → … (góc trên) → Install from VSIX…**

Lấy một repo Python công khai để quét:
```bash
git clone https://github.com/pallets/jinja
code jinja
```

## 7. Các ca kiểm thử

Bấm giờ bằng đồng hồ điện thoại. Mở sẵn **View → Output**, chọn kênh **GIRA Backend** để xem log.

| Mã | Thao tác | Kết quả mong đợi | Đạt? |
|---|---|---|---|
| TC-VM-01 | Mở thư mục `jinja`, bấm biểu tượng **GIRA** ở Activity Bar | Output **GIRA Backend** hiện các bước: tìm Python, tạo môi trường, cài thư viện, chạy backend. Không có cửa sổ hỏi token | |
| TC-VM-02 | Đo thời gian lần khởi động đầu | Khoảng 20–60 giây (tùy mạng). Ghi lại số giây | |
| TC-VM-03 | Nhìn thanh đầu dashboard và thanh trạng thái dưới cùng | Hiện **GIRA ✓ Connected** và **BE: Connected**. Rê chuột vào thấy địa chỉ `127.0.0.1:8765` | |
| TC-VM-04 | **GIRA: Scan** → chọn Local workspace | Dashboard mở, có bảng file xếp hạng, cột Code Health, đếm hotspot, bảng hàm | |
| TC-VM-05 | Mở một file `.py` đứng đầu danh sách | Có chú thích hạng file ở dòng 1 và độ phức tạp ở các dòng `def`; Problems panel có cảnh báo GIRA (nếu file có) | |
| TC-VM-06 | **GIRA: Scan** → GitHub URL `https://github.com/pallets/click` | Clone và quét xong, dashboard hiện kết quả của repo click | |
| TC-VM-07 | **GIRA: Export CSV Report** | File CSV lưu được, mở bằng trình soạn thảo thấy dòng tiêu đề `record_type,...` | |
| TC-VM-08 | Đóng hẳn VS Code, mở lại thư mục `jinja`, bấm GIRA | Backend lên lại trong vài giây, **không** cài lại thư viện | |
| TC-VM-09 | (Ubuntu, tùy chọn) Thử khi chưa cài `python3-venv` | Thông báo lỗi nói rõ không tạo được môi trường Python (VENV_FAILED), VS Code không treo | |
| TC-VM-10 | Tắt mạng máy ảo (Devices → Network → bỏ tích *Connect Network Adapter*), restore snapshot rồi cài lại và mở GIRA lần đầu | Báo lỗi cài thư viện (PIP_FAILED) dễ hiểu; bật mạng lại rồi chạy **GIRA: Restart Backend** thì chạy được | |
| TC-VM-11 | (Tùy chọn) Máy chỉ có Python 3.11 | Báo **PYTHON_NOT_FOUND**, nói rõ cần Python 3.12 trở lên | |
| TC-VM-12 | **Extensions → GIRA → Uninstall**, reload | Biểu tượng GIRA biến mất, không còn tiến trình `python` của GIRA chạy nền | |

**Chụp màn hình** ở TC-VM-03, 04, 05, 06 để đưa vào Test Report. Với TC-VM-01 và 02, copy toàn bộ log kênh **GIRA Backend** lưu vào file `.txt`.

## 8. Ghi kết quả

Chép bảng sau vào Test Report hoặc file kết quả:

```
Ngày thử:            __/12/2026
Người thử:           __________
Máy ảo:              Ubuntu 24.04 / Windows 11 (VirtualBox __), RAM 4 GB, 2 CPU
Python / Git / VS Code: ____ / ____ / ____
File VSIX:           gira-0.4.1-code-warnings.vsix (nguồn: outputs / CI artifact run #__)
Lần khởi động đầu:   ___ giây
Kết quả:             __/12 ca đạt
Lỗi gặp phải:        (mô tả + ảnh + log GIRA Backend)
```

Ca nào **không đạt**: ghi rõ bước làm, thông báo lỗi nguyên văn, kèm log, rồi tạo issue tại https://github.com/KhanhPhung2005/gira-code/issues. **Chỉ upload lên Marketplace khi TC-VM-01 đến TC-VM-08 đều đạt.**

## 9. Xử lý sự cố thường gặp

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| `PYTHON_NOT_FOUND` | Chưa cài Python, chưa tích "Add to PATH", hoặc Python dưới 3.12 | Cài Python 3.12+, hoặc đặt `gira.pythonPath` trỏ tới `python.exe` / `python3` |
| `VENV_FAILED` trên Ubuntu | Thiếu gói `python3-venv` | `sudo apt install python3-venv`, rồi **GIRA: Restart Backend** |
| `PIP_FAILED` | Máy ảo không có mạng hoặc mạng chặn PyPI | Kiểm tra mạng, rồi **GIRA: Restart Backend** |
| `PORT_IN_USE` | Mở hai cửa sổ VS Code cho hai repo khác nhau | Chỉ dùng một repo mỗi lần (giới hạn đã ghi trong README) |
| Máy ảo rất chậm | Thiếu RAM hoặc chưa bật ảo hóa | Tăng RAM máy ảo, bật VT-x/AMD-V trong BIOS |
| Scan GitHub URL lâu | Clone toàn bộ lịch sử | Bình thường với repo lớn; tối đa 10 phút |

Môi trường Python riêng của GIRA nằm trong thư mục lưu trữ của extension, thư mục con `backend-venv`:
- Windows: `%APPDATA%\Code\User\globalStorage\gira-c1se74.gira-git-analysis\backend-venv`;
- Ubuntu: `~/.config/Code/User/globalStorage/gira-c1se74.gira-git-analysis/backend-venv`.

Xóa thư mục này thì lần mở GIRA sau sẽ cài lại từ đầu; cách này dùng để thử lại TC-VM-01 mà không cần restore snapshot.

## 10. Thử nhanh bằng Docker

Docker chạy container Linux **không có màn hình**, nên chỉ thay được **một phần** máy ảo. Dùng để kiểm tra nhanh sau mỗi lần sửa code; trước khi upload Marketplace vẫn cần một lần thử trên VS Code desktop thật (máy ảo hoặc máy bạn cùng nhóm).

Cần: Docker Desktop đang chạy, file VSIX đã build (`python tools/build_connected_vsix.py`). Các file nằm trong `docker/clean-machine/`.

### 10.1. Kiểm tra backend trên máy sạch (tự động)

```powershell
.\.venv\Scripts\python.exe docker\clean-machine\run_smoke.py
```

Container chỉ có **Python 3.12 và Git** (`python:3.12-slim`). Script làm lại đúng các bước extension làm ở lần khởi động đầu: tạo môi trường riêng, cài bộ thư viện đã ghim, chạy backend lấy từ VSIX với token ngẫu nhiên, rồi quét một repo công khai qua đúng API mà extension dùng. Đổi repo bằng `--repo https://github.com/owner/name`; chỉ định VSIX khác bằng cách truyền đường dẫn file.

Kết quả lần chạy ngày 01/12/2026 với `gira-0.4.1-code-warnings.vsix` trên `pallets/jinja`: **17/17 kiểm tra đạt**.

| Kiểm tra | Kết quả |
|---|---|
| Tạo môi trường Python | 4,1 giây |
| Cài thư viện đã ghim từ PyPI | 26,8 giây; `pip check` sạch; đúng 15 gói đã ghim |
| Backend khởi động, `/health` = ready | 1,1 giây |
| Từ chối request sai token | Đạt (401) |
| Scan `pallets/jinja` | 10,2 giây; 60 file; commit `5ef7011` |
| Danh sách hàm, xếp hạng churn, Code Health, ML ranking | 100 hàm ở trang đầu; 12 file top 20%; 60 file có điểm, 9 hotspot; ML ở chế độ experimental |
| Không còn `risk_score` | Đạt |

### 10.2. Thử giao diện bằng code-server (VS Code trên trình duyệt)

```powershell
.\.venv\Scripts\python.exe docker\clean-machine\run_ui.py
```

Container có Python 3.12, Git, code-server 4.146.0 và GIRA cài từ file VSIX, kèm sẵn một repo mẫu. Mở **http://127.0.0.1:8080** bằng **Chrome hoặc Edge**. Cổng chỉ mở trên máy mình, nên không cần mật khẩu. Tắt bằng:
```powershell
docker rm -f gira-ui-test
```

**Lưu ý khi thử:**
- **Tin cậy workspace:** GIRA chỉ chạy trong workspace được tin cậy. VS Code desktop sẽ hỏi "Do you trust the authors?" và bạn bấm **Trust**. code-server không hiện hộp thoại này, nên `Dockerfile.ui` đã tắt sẵn cơ chế tin cậy trong image thử nghiệm (chỉ trong container, không ảnh hưởng VS Code trên máy).
- **Dashboard trắng:** webview của code-server cần Service Worker. Một số trình duyệt nhúng chặn tính năng này (trình duyệt trong app Claude là một ví dụ), nên dashboard hiện trắng. Mở bằng Chrome hoặc Edge thường thì không gặp lỗi này.

Kết quả lần thử ngày 01/12/2026: biểu tượng GIRA xuất hiện sau khi tin cậy workspace; lần đầu extension tự tạo `backend-venv` và cài thư viện, sau đó tự chạy backend; thanh trạng thái báo **BE: Connected**; lệnh **GIRA: Scan → Local workspace** quét xong 60 file (khớp với mục 10.1). Dashboard trắng trong trình duyệt nhúng vì lý do trên; khi mở bằng trình duyệt thường, người thử xác nhận **dashboard hiển thị ổn**.

### 10.3. Docker không thay được gì
- Không thử được **Windows** (container trên máy là Linux).
- Không thử được **VS Code desktop**: hộp thoại Trust, thông báo, thanh trạng thái, SecretStorage của bản desktop.
- Vì vậy các ca TC-VM-01 đến TC-VM-08 ở mục 7 vẫn cần chạy một lần trên Windows desktop trước khi upload.
