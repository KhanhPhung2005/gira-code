# Hướng dẫn Sprint 2 của Nhật

Code đã triển khai các task 2.01–2.11 và 2.19 (GIRA-30–40, GIRA-48). Bạn cần chạy lại theo hướng dẫn, xem kết quả, giải thích được policy, nhờ review và đưa code vào develop để hoàn tất nghiệm thu. Đây không phải xác nhận Jira Done.

## 1. Mở đúng công cụ và thư mục

Ảnh bạn gửi là Visual Studio. Backend vẫn chạy bằng PowerShell, nhưng extension GIRA là extension của **Visual Studio Code**. Muốn nhấn F5 để thử extension, hãy mở VS Code và chọn Open Folder → D:\CAPSTONE 1\gira-code.

Mở PowerShell tại thư mục đó. Các lệnh dưới đây dùng PowerShell trên Windows. Không cần Activate.ps1; gọi thẳng Python trong .venv để tránh lỗi execution policy.

```powershell
Set-Location 'D:\CAPSTONE 1\gira-code'
py -0p
git status --short --branch
```

Máy được kiểm tra có Python 3.14.3. Code mới được kiểm thử bằng phiên bản này. Nếu .venv đã tồn tại sau này, kiểm tra phiên bản trước khi dùng; không xóa môi trường đang có của nhóm.

```powershell
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-api-test.lock.txt
npm.cmd --prefix extension ci
```

Giữ nguyên lockfile khi cài. npm.cmd tránh việc PowerShell chặn npm.ps1. Không cần cài thư viện tính complexity riêng; phần này dùng AST của Python với policy được ghi rõ.

## 2. Chạy bộ test trước

```powershell
npm.cmd --prefix extension test
.\.venv\Scripts\python.exe -m pytest backend/tests -q -p no:cacheprovider
```

Chạy extension trước để tạo extension/out/client.js, nhờ đó bài test Python có thể gọi TypeScript client qua dịch vụ thật. Bài symlink có thể skip nếu Windows chưa cấp quyền. Các bài live integration không được skip chỉ vì bạn quên compile extension.

Nếu muốn tập trung vào phần mới:

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests/test_sprint2.py backend/tests/test_sprint2_integration.py -q -p no:cacheprovider
```

Đọc docs/SPRINT2_EVIDENCE.md để biết kết quả thực đã chạy; đừng tự ghi số expected thành số passed.

## 3. Tạo dữ liệu demo biết trước kết quả

Tạo repo demo ngoài repo code. Mỗi lần chọn thư mục mới để không ghi đè dữ liệu cũ:

```powershell
$giraDemo = Join-Path $env:LOCALAPPDATA ('GIRA\demo-sprint2-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
$giraEvidence = Join-Path $env:LOCALAPPDATA 'GIRA\evidence-sprint2'
.\.venv\Scripts\python.exe -m backend.create_sprint2_demo --directory $giraDemo
.\.venv\Scripts\python.exe -m backend.sprint2 --repository $giraDemo --revision HEAD --output "$giraEvidence\report.json" --dataset-output "$giraEvidence\training-features.json"
$giraReport = Get-Content "$giraEvidence\report.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$giraReport.files | Format-List
```

Với cấu hình mặc định 90 ngày, sample.py phải có:

| Giá trị | Kết quả |
|---|---|
| added_lines / deleted_lines / churn | 6 / 1 / 7 |
| touching_commits / contributor_count | 4 / 2 |
| loc / executable_loc / relative_churn | 5 / 5 / 1.2 |
| file_age_days / recency_days | 19 / 0 |
| qualified_name / source range / complexity | f / dòng 2–5 / 2 |

Giải thích: tạo file +1 dòng; sửa một dòng +1/-1; rename không thêm churn nhưng tính một touch; thêm hàm +4 dòng. Tổng churn=6+1=7. `relative_churn` là M1 thích ứng ở mức file: 6 dòng phía thêm / 5 executable LOC = 1.2. Function f có một if nên complexity=1+1=2. Không có điểm ML ở Sprint 2.

training-features.json là đầu vào feature gửi Phụng, dùng cùng extractor với API. Nó chưa có nhãn bug; Phụng bổ sung nhãn từ pipeline đã audit.

## 4. Quét repo GIRA thật

```powershell
.\.venv\Scripts\python.exe -m backend.sprint2 --repository 'D:\CAPSTONE 1\gira-code' --revision HEAD --output "$giraEvidence\gira-report.json"
```

HEAD là commit đã lưu. Code đang sửa nhưng chưa commit sẽ không được đưa vào source snapshot. Muốn phân tích chính code mới vừa triển khai, commit nó vào nhánh feature trước rồi quét SHA/HEAD mới. Không cần push để quét commit local.

Tất cả đường dẫn output/SQLite phải nằm ngoài repository đang được phân tích. Không lưu report.json ngay trong gira-code.

## 5. Chạy API Sprint 2

Trong PowerShell tại gira-code, tạo token ngẫu nhiên và chạy service. Token tồn tại trong phiên PowerShell; không ghi token vào Git hoặc ảnh bằng chứng.

```powershell
$env:GIRA_SESSION_TOKEN = .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(32))"
$env:GIRA_SESSION_TOKEN | Set-Clipboard
.\.venv\Scripts\python.exe -m backend.sprint2_api --repository $giraDemo --config backend/sprint2_config.json
```

Lệnh Set-Clipboard giúp dán token vào hộp mật khẩu của extension. Dịch vụ chạy ở http://127.0.0.1:8765. Để quét repo GIRA, thay $giraDemo bằng 'D:\CAPSTONE 1\gira-code'. Backend phục vụ repo nào thì cửa sổ extension phải mở đúng Git root của repo đó.

SQLite mặc định nằm trong %LOCALAPPDATA%\GIRA\sprint2. Có thể chọn đường dẫn ngoài repo bằng --database. Mỗi database chỉ cho một tiến trình service sở hữu. Dừng bằng Ctrl+C trước khi chạy service khác trên cùng cổng/database.

Feature schema `file-python-s2-v3` dùng toàn bộ lịch sử first-parent đáng tin cậy trước/tại commit đã chọn (`history_scope=all`); không còn `lookback_days`. `relative_churn` là M1 thích ứng ở mức file: `added_lines / executable_loc`; nếu executable LOC bằng 0 thì tỷ lệ thiếu với reason `ZERO_EXECUTABLE_LOC`. Đây không phải M1 chính xác cấp binary trong bài báo. Cửa sổ 90 ngày sau commit chỉ dành cho nhãn nghiên cứu, chưa được extractor tính. Report ghi nguyên cấu hình/hash; thay cấu hình sẽ không reuse kết quả cũ.

## 6. Chạy extension thật trong VS Code

1. VS Code chính mở gira-code, cài dependency/compile như bước 1–2.
2. Nhấn F5, chọn Run GIRA Extension (Sprint 2 Service).
3. Trong cửa sổ Extension Development Host vừa mở, Open Folder đúng $giraDemo (hoặc repo backend đã chọn).
4. Nếu workspace tin cậy, xác nhận Trust. Nếu mở nhiều folder, chọn chính xác repo khi được hỏi.
5. Settings: gira.mode=service, gira.apiVersion=v2, gira.serviceUrl=http://127.0.0.1:8765, gira.revision=HEAD.
6. Ctrl+Shift+P → GIRA: Set Session Token → dán token đã copy; sau đó GIRA: Scan.
7. Báo cáo phải có Git metrics, LOC/relative churn/age/recency và bảng hàm. Dòng báo cáo giải thích chưa có điểm ML.
8. Scan lần nữa: có thể reuse scan_id. Dừng/khởi động backend lại, token mới thì chạy Set Session Token lại, scan cùng input: kết quả cũ vẫn đọc được từ SQLite.
9. Sửa file nhưng chưa commit rồi scan: phải cảnh báo dirty; source metrics vẫn từ SHA đã chọn.
10. Thử revision không tồn tại: phải có lỗi, báo cáo thành công trước đó vẫn được giữ và ghi rõ là báo cáo cũ.

Nếu hiện lỗi phiên bản API, kiểm backend đang chạy backend.sprint2_api chứ không phải backend.api cũ. Extension mặc định gira.apiVersion=v1 với backend.sprint2_api: có SQLite và endpoint function riêng. Prototype cũ chỉ có khi chạy backend.api riêng.

## 7. Kiểm API bằng PowerShell, nếu muốn ghi bằng chứng

Mở PowerShell thứ hai, nhập token bằng Read-Host. Không lưu token vào file bằng chứng.

```powershell
$giraToken = Read-Host 'Paste session token'
$giraHeaders = @{ Authorization = "Bearer $giraToken" }
$giraBase = 'http://127.0.0.1:8765'
$giraRepo = Invoke-RestMethod "$giraBase/api/v1/repository" -Headers $giraHeaders
$giraBody = @{ repository_id=$giraRepo.repository_id; revision='HEAD'; model_id='git-metrics-only'; configuration_id='python-sprint2-v2'; reuse_completed=$true } | ConvertTo-Json
$giraAccepted = Invoke-RestMethod "$giraBase/api/v1/scans" -Method Post -Headers $giraHeaders -ContentType 'application/json' -Body $giraBody
do {
    Start-Sleep -Milliseconds 500
    $giraStatus = Invoke-RestMethod "$giraBase$($giraAccepted.status_url)" -Headers $giraHeaders
} while ($giraStatus.status -in @('accepted','running'))
$giraStatus
if ($giraStatus.status -eq 'completed') {
    Invoke-RestMethod "$giraBase$($giraAccepted.status_url)/result" -Headers $giraHeaders
    Invoke-RestMethod "$giraBase$($giraAccepted.status_url)/functions" -Headers $giraHeaders
}
```

## 8. Bằng chứng cho từng nhiệm vụ của bạn

| Task | Code chính | Bằng chứng cần trình bày |
|---|---|---|
| GIRA-30 / 2.01 | extraction.GitReader.validate, sprint2_api, extension/client | root đúng/sai, Git rỗng, multi-root/trusted workspace |
| GIRA-31 / 2.02 | GitReader.validate, API submit, storage | full SHA, config/hash, đổi HEAD/dirty không đổi source đã pin |
| GIRA-32 / 2.03 | extraction.extract commits | hash, parents, timestamps, tác giả, reachable và in_window |
| GIRA-33 / 2.04 | parse_changes, extract | demo +6/-1/churn7, Unicode, binary và expected fixtures |
| GIRA-34 / 2.05 | extraction, SPRINT2_POLICIES.md | merge first-parent, rename50, exclusions, shallow null+reason |
| GIRA-35 / 2.06 | extraction, sprint2_contracts | relative churn=7/5 và frequency=4/90 với demo |
| GIRA-36 / 2.07 | extraction | 2 contributor, age19, recency0; giải thích mốc snapshot |
| GIRA-37 / 2.08 | ls-tree + cat-file theo blob_id | source tại SHA không đổi khi sửa working tree |
| GIRA-38 / 2.09 | feature_vector, dataset_rows, schemas | cùng SHA/config → offline và API dùng cùng feature definitions |
| GIRA-39 / 2.10 | static_python | hàm/method/nested/async, definition_index, dòng 1-based inclusive |
| GIRA-40 / 2.11 | Decisions, analyze_source | complexity2 của f, syntax/binary/encoding flags, không chạy code target |
| GIRA-48 / 2.19 | storage, sprint2_api | SQLite metadata, restart giữ report, config/runtime đổi không reuse sai |

Đọc SPRINT2_POLICIES.md để giải thích công thức. Policy first-parent của Sprint 2 khác prototype --no-merges; do đó có schema/phiên bản mới. Nhờ Phụng review definitions và cửa sổ 90 ngày; Dương review client/report; Tú review test/evidence. Không coi task của thành viên khác Done là thay cho kiểm chứng của bạn.

## 9. Lưu code và đưa vào develop

Code được bàn giao ở working tree hiện tại, chưa commit/push. Khi bắt đầu, repo đang ở main. Không commit trực tiếp lên main. Thực hiện từng khối, kiểm tra lỗi trước khi tiếp tục.

**Cách nên dùng: nhánh feature → Pull Request vào develop.**

```powershell
Set-Location 'D:\CAPSTONE 1\gira-code'
git status --short --branch
git fetch origin
git switch -c feature/sprint2-nhat
git add .gitignore README.md backend docs extension
git diff --cached --stat
git diff --cached --check
```

Đọc danh sách staged: chỉ nên có source, test, schema/config và tài liệu. .vs, .venv, node_modules, SQLite và token không được đưa lên. Nếu có thay đổi riêng của bạn xuất hiện sau lần bàn giao, review chúng trước khi commit.

```powershell
git commit -m "feat(sprint2): implement Nhat Git features, Python analysis and SQLite"
git merge origin/develop
```

Nếu merge có conflict: mở các file được Git liệt kê, giữ giao diện dữ liệu đã thống nhất, xóa dấu conflict sau khi giải quyết, git add đúng file rồi git commit. Nếu chưa biết giải quyết, git merge --abort đưa về trạng thái trước merge (commit Sprint 2 vẫn còn). Không chạy reset --hard hoặc force push.

Sau merge sạch, chạy lại test nếu có thay đổi tích hợp, rồi:

```powershell
npm.cmd --prefix extension test
.\.venv\Scripts\python.exe -m pytest backend/tests -q -p no:cacheprovider
git push -u origin feature/sprint2-nhat
```

Trên GitHub mở repo KhanhPhung2005/gira-code → Pull requests → New pull request:

- base: develop
- compare: feature/sprint2-nhat
- mô tả 12 task, policy, kết quả test thực và giới hạn; dùng docs/SPRINT2_EVIDENCE.md làm căn cứ.
- nhờ review rồi Merge pull request. Khi PR được merge, code mới nằm trong develop.

Tại snapshot được kiểm tra, main đã có function API contract mà origin/develop local chưa có. Nhánh feature tạo từ checkout hiện tại mang cả dependency đó; cần nhìn diff PR sau git fetch để tránh bỏ sót/thêm nhầm thay đổi. Chưa kiểm remote mới nhất trong lần bàn giao; git fetch ở trên là bước cập nhật của bạn.

**Nếu nhóm yêu cầu push trực tiếp develop:** vẫn tạo và commit nhánh feature trước như trên, rồi dùng develop local (lần đầu máy này chưa có develop):

```powershell
git fetch origin
git switch -c develop --track origin/develop
git pull --ff-only origin develop
git merge --no-ff feature/sprint2-nhat
npm.cmd --prefix extension test
.\.venv\Scripts\python.exe -m pytest backend/tests -q -p no:cacheprovider
git push origin develop
```

Nếu đã có develop local, thay lệnh tạo nhánh bằng git switch develop. Nếu GitHub chặn push vì branch protection, dùng Pull Request; không force push. Nếu push bị từ chối do người khác vừa cập nhật, fetch và merge origin/develop, giải quyết conflict/test rồi push lại.

Sau khi đã merge qua PR, cập nhật develop local bằng git switch develop (hoặc tạo tracking branch lần đầu) rồi git pull --ff-only origin develop.

## 10. Hoàn tất nghiệm thu

Cho mỗi task: lưu commit/PR, input/config, expected/actual, log test, ảnh UI liên quan và reviewer. Chỉ chuyển Jira Done sau khi đạt Definition of Done của nhóm. Peer review, thao tác UI thực tế và merge develop là bước bạn/nhóm còn thực hiện; công cụ không tự thay trạng thái Jira.
