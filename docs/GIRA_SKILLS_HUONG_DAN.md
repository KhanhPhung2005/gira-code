# Cách dùng bộ skill GIRA trong Codex

Mở thư mục `D:\CAPSTONE\gira-code-develop` trong Codex. Các skill nằm trong `.codex/skills/`; Graphify được cài từ [Graphify-Labs/graphify](https://github.com/Graphify-Labs/graphify), bản CLI `graphifyy==0.9.102`, tách khỏi môi trường Python backend. Skill sẽ được Codex nhận ở lượt chat mới hoặc sau khi mở lại dự án.

| Việc cần làm | Gõ một câu trong Codex |
| --- | --- |
| Làm trọn một sprint | `$gira-stage Sprint 4` |
| Đối chiếu thiết kế với code trước khi làm | `$gira-design Kiểm phần API của Sprint 4` |
| Kiểm dữ liệu và nhãn ML | `$gira-data-gate Kiểm file nhãn Underthesea trước khi train` |
| Rà lỗi code | `$gira-code-review Rà các thay đổi chưa commit trên develop` |
| Xin báo cáo phần vừa làm | `$gira-report Tổng kết công việc hôm nay` |
| Hỏi quan hệ giữa các file/hàm | `$graphify Giải thích luồng Scan từ extension đến backend` |

`$gira-stage Sprint N` là **một yêu cầu cho Codex làm hết những việc khả thi của giai đoạn đó**: đọc tài liệu, lập danh sách việc, triển khai, chạy test, cập nhật bằng chứng và báo cáo. Đây không phải lệnh PowerShell và không tự xác nhận thay Tú, nhóm hoặc thầy. Các việc cần duyệt vẫn để mở và được nêu trong báo cáo. Skill không tự push, merge hay cập nhật Jira.

Graphify local ở `D:\CAPSTONE\.tools\bin\graphify.exe`. Muốn gọi trực tiếp trong PowerShell:

```powershell
cd D:\CAPSTONE\gira-code-develop
& 'D:\CAPSTONE\.tools\bin\graphify.exe' query 'scan result extension'
& 'D:\CAPSTONE\.tools\bin\graphify.exe' update .
```

Graph đã được dựng từ code bằng `--code-only`; thư mục `graphify-out/` là dữ liệu sinh lại được và bị Git bỏ qua. Lệnh quét code này không chạy source của repo được phân tích; nó chỉ đọc source GIRA đang làm. Muốn dùng trên máy khác, cần cài Graphify và dựng lại graph trên máy đó.

Các skill chỉ là hướng dẫn làm việc cho Codex, không tự tạo code nếu không được gọi. Khi gọi một sprint, Codex phải đọc bộ tài liệu thiết kế, roadmap, kế hoạch và checklist, rồi so trạng thái code thực tế. Việc đã chạy test nhưng thiếu review vẫn chưa được đánh dấu Done.
