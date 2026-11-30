# Pilot A1: việc còn lại cho người gắn nhãn (trạng thái ngày 24/11/2026)

> **Cập nhật 29/11/2026:** `risk_score` đã bị gỡ khỏi dự án. Backend không còn `risk_scoring.py`, `research_labeling.py`, cờ `--risk-score-enablement` hay `--research-labeling`. API không còn trường `risk_score`/`official_risk_score_enabled`. FR-07 nay là Code Health và hotspot. Các đoạn nói về risk_score bên dưới chỉ còn giá trị lịch sử.


Phần kỹ thuật đã xong. Repo đã chọn, snapshot đã chụp.

Hướng dẫn đầy đủ nằm ở `D:\CAPSTONE\outputs\ml_pilot\gira_risk_score_pilot_A1_2026-11-24\HUONG_DAN_PILOT_A1.md`, từ **Bước 4.2**. File này chỉ liệt kê sẵn mã commit và lệnh cho từng repo.

**Quy tắc bắt buộc**
- Không dùng AI để gợi ý nhãn.
- Không `git pull` các repo trong `D:\CAPSTONE\pilot_repos`.
- Không sửa tay file trong `pilots\`.

## 4 repo đã chọn (theo `prechecks.jsonl`, 2 đợt, 20 lần kiểm)

| Tên | Repo | Khối lượng | gira.revision giai đoạn current | gira.revision giai đoạn retro |
|---|---|---|---|---|
| tablib | jazzband/tablib | 14 | `b6a75dcbe01cc42b3fd45ae5005901e2639fa7a7` | `c8ff4e17ed798325a88b6bc3c87530be02a4970f` |
| markdown | python-markdown/markdown | 60 | `5609061bd3359e882b745de184ebfe5ef1c08011` | `7be0cff7318f9e0abf8a9481a4238a86e626530a` |
| alembic | sqlalchemy/alembic | 59 | `a10b6da895bcde34afbe4c31a14c39b8daac01ca` | `c116cbc0f39d9df2b4ce5f1871043a622ca8774f` |
| babel | python-babel/babel | 57 | `aeca9fa259ad50e790b51a8475bfa415888932ee` | `6ba6701e790f2f4b482ab5919cdf79f9cfef259b` |

Nên làm tablib trước. Repo này ít commit nhất, phù hợp để làm quen quy trình.

## Lặp lại cho từng repo (thay `tablib` bằng tên repo)

**Terminal 1: backend chế độ research**
```powershell
cd D:\CAPSTONE\gira-code-develop
.venv\Scripts\python -m backend.sprint2_api --repository D:\CAPSTONE\pilot_repos\tablib --research-labeling
```
Trên máy Phụng có biến môi trường người dùng `GIRA_SESSION_TOKEN`, nên backend dùng **cùng một token** cho mọi repo. Khi đó không có file `.token` riêng cho từng repo, và VS Code không cần đặt lại token khi chuyển repo. Nếu VS Code báo token sai, chạy **GIRA: Set Session Token** và dán giá trị của biến đó.

**Terminal 2: công cụ pilot**
```powershell
cd D:\CAPSTONE\outputs\ml_pilot\gira_risk_score_pilot_A1_2026-11-24
$py = "D:\CAPSTONE\gira-code-develop\.venv\Scripts\python.exe"
```

**VS Code phải mở đúng thư mục repo pilot** (ví dụ `code --new-window D:\CAPSTONE\pilot_repos\tablib`). Nếu vẫn mở `gira-code-develop`, GIRA sẽ báo "The workspace does not match the backend repository". Nên đặt `gira.revision` trong Workspace settings (`.vscode/settings.json` của repo pilot, đã thêm vào `.git/info/exclude`), không đặt trong User settings.

**Các bước**
1. **Current.** Mở `D:\CAPSTONE\pilot_repos\tablib` trong VS Code. Đặt `gira.revision` bằng mã current, bấm Scan, vào tab 6 và gắn nhãn mọi commit. Sau đó chạy `& $py pilot_tools_a1.py fetch --name tablib --stage current`.
2. **Retro.** Đặt `gira.revision` bằng mã retro, Scan lại, gắn nhãn các commit còn trống. Sau đó chạy `& $py pilot_tools_a1.py fetch --name tablib --stage retro`.
3. **Outcome.** Chạy `& $py pilot_tools_a1.py outcome-sheet --name tablib`, rồi điền `pilots\tablib\outcome_primary.csv`. Tiếp theo đặt `$env:GITHUB_TOKEN` trong chính terminal này, chạy `& $py pilot_tools_a1.py push-outcome --name tablib`, rồi chạy `Remove-Item Env:GITHUB_TOKEN`.
4. **Duyệt mù.** Chạy `& $py pilot_tools_a1.py review-sheet --name tablib`. Gửi `pilots\tablib\review_second.csv` cho người duyệt thứ hai. Người đó điền `label` và `reviewer` (GitHub login của mình), rồi ghi đè lại đúng file đó.
5. **Kiểm tra.** Chạy `& $py pilot_tools_a1.py status`. Repo hoàn tất khi có `current: True`, `retro_complete: True` và `second_review: True`.

## Khi cả 4 repo đã hoàn tất

Chạy `& $py pilot_tools_a1.py evaluate` **một lần duy nhất**. Nếu kết quả PASS, xem Bước 7 trong hướng dẫn để bật `risk_score`.
