# Áp dụng hai bài báo trong GIRA (CK-022)

Cập nhật 25/11/2026, theo code ở `develop` `ee7d0a9` và các kết quả holdout v5, v6, v7 cùng pilot A1. Có thể dùng làm mục "Cơ sở lý thuyết / Phương pháp tham khảo" trong báo cáo đồ án.

## 1. Hai bài báo

| # | Bài báo | DOI |
|---|---|---|
| [1] | N. Nagappan, T. Ball. *Use of Relative Code Churn Measures to Predict System Defect Density.* ICSE 2005 | 10.1145/1062455.1062514 |
| [2] | J. Śliwerski, T. Zimmermann, A. Zeller. *When Do Changes Induce Fixes?* MSR 2005 (thường gọi là thuật toán **SZZ**) | 10.1145/1082983.1083147 |

Nhóm đọc bản đầy đủ do Microsoft Research lưu (bài 1) và bản do đồng tác giả Thomas Zimmermann lưu (bài 2).

Hai bài giải quyết **hai nửa** của bài toán GIRA:
- bài [1] trả lời câu hỏi **"đo cái gì"**: các đặc trưng dựa trên churn;
- bài [2] trả lời câu hỏi **"biết file nào thật sự có lỗi bằng cách nào"**: gán nhãn từ lịch sử sửa lỗi.

---

## 2. Bài [1] Nagappan & Ball: relative code churn

### 2.1 Bài báo làm gì
- **Bài toán:** dự đoán **mật độ lỗi** của từng **binary** trong Windows Server 2003, dựa trên lượng code thay đổi giữa hai phiên bản (W2k3 và W2k3 SP1).
- **Đặc trưng:** 8 chỉ số churn **tương đối** M1–M8. Mỗi chỉ số là một tỷ lệ, ví dụ M1 = số dòng thêm/sửa chia tổng LOC thực thi, M2 = số dòng xóa chia tổng LOC, M3 = số file bị đổi chia tổng số file…
- **Mô hình:** hồi quy (có PCA) để dự đoán mật độ lỗi, và phân loại binary dễ lỗi hay không.
- **Kết luận chính:** churn **tương đối** dự đoán lỗi tốt hơn churn tuyệt đối, và các chỉ số churn là dấu hiệu sớm, đáng tin về độ dễ lỗi.

### 2.2 GIRA đã áp dụng gì

| Ý tưởng của bài | Trong GIRA | Trạng thái |
|---|---|---|
| **M1**: churned LOC / total executable LOC | `relative_churn = added_lines / executable_loc` cho từng file Python ([extraction.py:402](../backend/extraction.py), [SPRINT2_POLICIES.md](SPRINT2_POLICIES.md) dòng 28, 39) | ✅ **Dạng điều chỉnh** |
| Mẫu số là LOC **thực thi**, bỏ dòng trống và comment | `executable_loc` chỉ đếm dòng có token code. Nếu bằng 0 thì `relative_churn = null` kèm lý do `ZERO_EXECUTABLE_LOC`, không chia cho 1 | ✅ |
| Churn tuyệt đối (thêm, xóa) | `added_lines`, `deleted_lines`, `churn = added + deleted` | ✅ |
| Tần suất và thời gian thay đổi (gần với M5, M6) | `touching_commits`, `change_frequency`, `recency_days`, `file_age_days` | ◐ Cùng tinh thần, công thức khác |
| M2–M4, M7, M8 (xóa/tổng LOC, số file bị đổi…) | Không tạo thành đặc trưng riêng | ✘ |
| Kết luận "churn dự đoán lỗi" | **Được GIRA kiểm chứng lại trên dữ liệu mới**: churn là **thứ tự review chính thức** (`within_repo_top20_log_churn_v3`) | ✅ |
| Mô hình hồi quy/PCA dự đoán mật độ lỗi | Không dùng. GIRA thử LR, RF, learning-to-rank (rank_v6) và xác suất v5 ở **mức file** | ✘ (có lý do, xem 2.3) |

### 2.3 Khác biệt và lý do

| Bài [1] | GIRA | Lý do |
|---|---|---|
| Đơn vị là **binary** | Đơn vị là **file Python** | GIRA chạy trong VS Code, gợi ý file nào cần review |
| Churn **giữa hai release** | Churn trong **lịch sử trước snapshot** | Repo Python mã nguồn mở không có release nội bộ cố định như Windows |
| "Added + **changed** LOC" | `added_lines` của Git numstat (đã gồm dòng mới thay dòng cũ) | Git không tách riêng "dòng sửa", nên GIRA dùng phía thêm làm đại diện |
| Nhãn là **mật độ lỗi** sau phát hành | Nhãn là **file có commit sửa lỗi trong 90 ngày sau snapshot** | Không có hệ thống báo lỗi nội bộ; dùng nhãn từ bài [2] |

Vì những khác biệt này, tài liệu GIRA ghi rõ: *đây là đặc trưng lấy cảm hứng từ M1, không phải M1 được tái lập chính xác, và không so trực tiếp với số liệu của bài*.

### 2.4 Kết quả GIRA so với bài
| Đợt kiểm định | Thứ tự churn (top 20% file) | Ngẫu nhiên |
|---|---|---|
| Holdout v6 (1.499 file, 10 repo có file lỗi) | Bắt được **58,6%** file cần sửa lỗi trong 90 ngày | khoảng 20% |
| Holdout v7 (1.444 file, 12 repo) | **50,0%** | khoảng 20% |

Kết quả này **ủng hộ** kết luận của bài [1]: churn là chỉ báo mạnh. Các mô hình học máy phức tạp hơn (LR, RF, rank_v6) **không vượt được** thứ tự churn trên dữ liệu chưa từng thấy (FAIL_KEEP_CHURN ở v6 và v7). Phép so churn với ngẫu nhiên ở v6 là phân tích sau, không đăng ký trước, nên được ghi là "evaluated", không ghi "validated".

---

## 3. Bài [2] Śliwerski, Zimmermann & Zeller (SZZ)

### 3.1 Bài báo làm gì
- **Bài toán:** tìm **thay đổi nào gây ra lỗi** (fix-inducing change) trong lịch sử CVS của Mozilla và Eclipse.
- **Bước 1, liên kết commit sửa lỗi với báo cáo lỗi:**
  - **cú pháp**: số bug hoặc từ khóa như *fix, bug, defect, patch* trong thông điệp commit;
  - **ngữ nghĩa**: đối chiếu với báo cáo lỗi trong Bugzilla.

  Commit được nhận là fix khi độ tin cậy đủ cao.
- **Bước 2, truy ngược:** với mỗi fix, dùng `cvs annotate` (tương đương `git blame`) trên **phiên bản ngay trước fix**, tại các dòng bị fix xóa hoặc sửa, để tìm commit đã viết ra các dòng đó. Commit này là ứng viên gây lỗi. Ứng viên nào viết **sau** thời điểm báo lỗi thì bị loại.
- **Phát hiện tiêu biểu:** thay đổi lớn hơn có xu hướng gây lỗi nhiều hơn, và thời điểm commit có liên quan đến khả năng gây lỗi.

### 3.2 GIRA đã áp dụng gì

**(a) Trong sản phẩm: chọn commit cần maintainer xác nhận** ([bugfix_labels.py](../backend/bugfix_labels.py) dòng 25–31, 139–150)

| Ý tưởng SZZ | Trong GIRA |
|---|---|
| Bằng chứng **cú pháp**: từ khóa fix, bug… | Danh sách từ khóa theo SZZ, thêm *regression, crash*. Loại các "fix" không phải lỗi như typo, docs, lint, test, typing |
| Bằng chứng **ngữ nghĩa** | Thay bằng **maintainer tự gắn nhãn** `bugfix` hoặc `not_bugfix` trong tab Labels, có kiểm quyền push trên GitHub |
| Giảm sai sót do chỉ dựa vào từ khóa | Ngoài commit có từ khóa, GIRA lấy thêm **một mẫu ngẫu nhiên** commit không có từ khóa để đo tỷ lệ fix bị bỏ sót (`missed_fix_rate`, hiện trên thẻ xác suất) |

**(b) Ngoài sản phẩm: làm sạch nhãn huấn luyện v6** (`outputs/ml_pilot/gira_szz_labels_v6_2026-11-15/szz_labels_v6.py`)

| Bước SZZ | Cách làm trong GIRA v6 |
|---|---|
| Độ tin cậy của liên kết fix (§3) | `sem = 2` nếu maintainer phân loại thay đổi là bugfix (news fragment); `syn` +1 nếu tiêu đề có từ khóa SZZ, +1 nếu có tham chiếu issue. Chấp nhận theo đúng luật của bài: `sem > 1 ∨ (sem = 1 ∧ syn > 0)` |
| Truy ngược bằng annotate (§4) | `git diff -U0 F^ F` lấy dòng bị xóa hoặc sửa, rồi `git blame --porcelain -w -M -C F^` trên toàn file. Nếu ít nhất một dòng có gốc là **tổ tiên của snapshot**, thì lỗi **đã tồn tại tại snapshot**, và file được gắn POSITIVE |
| Loại ứng viên xuất hiện sau thời điểm báo lỗi | Fix chỉ sửa code viết **sau** snapshot thì gắn UNKNOWN (`POST_SNAPSHOT_ORIGIN`) và bị loại khỏi huấn luyện và đánh giá |
| *(GIRA bổ sung, nhóm chốt ngày 15/11/2026)* | **R1**: file chỉ nhận code phụ trợ thì không tính. **R2**: commit chạm hơn 20 file (commit rối) thì không tính. **R3**: thư mục `tests_*` không phải code sản phẩm |

Kết quả làm sạch: trên toàn bộ dữ liệu, **1.130** file dương của nhãn cũ (v5) còn **879** file dương ở v6. Không file dương nào bị đổi thành âm; các luật chỉ chuyển sang UNKNOWN. Riêng tập validation v3, 92/205 file dương hóa ra đến từ commit rối. Holdout v5 khá sạch: giữ 67/77.

**(c) Dùng nhãn SZZ ở đâu**
- Huấn luyện model **rank_v6**, dùng nhãn `szz-fragment-bugfix-90d-v6-r123`.
- Gán nhãn cho **holdout v7**, dùng cùng quy tắc, và người duyệt các commit liên quan.

### 3.3 Khác biệt và lý do
| Bài [2] | GIRA | Lý do |
|---|---|---|
| Liên kết với **Bugzilla** | Không có hệ thống báo lỗi; dùng nhãn maintainer (sản phẩm) và news fragment cùng tham chiếu issue (dữ liệu huấn luyện) | Repo Python trên GitHub không có Bugzilla thống nhất |
| Mục tiêu: tìm **commit gây lỗi** | Mục tiêu: **file sẽ cần sửa lỗi trong 90 ngày**. Blame chỉ dùng để chứng minh lỗi đã có tại snapshot | GIRA dự báo file nào cần review, không phân tích từng commit |
| Chạy trên toàn bộ lịch sử | SZZ chỉ chạy **offline** để làm dữ liệu. Khi người dùng scan, không chạy blame | Tránh làm chậm scan; sản phẩm dựa vào nhãn của maintainer |

---

## 4. Bảng tổng hợp: ý tưởng → GIRA → bằng chứng

| Ý tưởng | Bài | Trong GIRA | Bằng chứng |
|---|---|---|---|
| Relative churn (M1) | [1] | Đặc trưng `relative_churn` | `extraction.py`, `SPRINT2_POLICIES.md`, fixture test |
| Churn dự đoán lỗi | [1] | Thứ tự review chính thức | Holdout v6 58,6%, v7 50% |
| Từ khóa fix kiểu SZZ | [2] | Danh sách commit cần gắn nhãn | `bugfix_labels.py`, test `test_bugfix_labels.py` |
| Bằng chứng ngữ nghĩa | [2] | Nhãn maintainer có kiểm quyền | Tab Labels, lịch sử `bugfix_label_events` |
| Annotate/blame để tìm gốc lỗi | [2] | Làm sạch nhãn v6, loại `POST_SNAPSHOT_ORIGIN` | `szz_labels_v6.py`, 8 trường hợp tổng hợp đều đúng |
| Mô hình dự đoán từ churn | [1] | Đã thử LR, RF, rank_v6: không vượt churn | Holdout v6, v7: FAIL_KEEP_CHURN |
| Độ phức tạp cyclomatic (tài liệu bổ sung) | [3] | `raw_complexity` = số điểm quyết định + 1; độ ưu tiên hàm; cảnh báo `GIRA_COMPLEX_FUNCTION`; quy tắc `COMPLEX_FUNCTION` của Code Health bắt đầu trừ điểm ở 10 | `static_python.py` (lớp `Decisions`), `code_health.py`, `CODE_HEALTH_GUIDE_VI.md` |

**Ghi chú về [3]:** bài McCabe không thuộc hai bài báo chính của CK-022. Nó là cơ sở cho **số đo độ phức tạp hàm** mà GIRA dùng ở ba chỗ: độ ưu tiên hàm, cảnh báo code và Code Health. Ngưỡng 10 lấy từ đề xuất của McCabe; các mức 15 và 25 cùng ngưỡng của những quy tắc Code Health khác là quy ước do nhóm chọn.

---

## 5. Giới hạn (ghi trong báo cáo)
- `relative_churn` là **điều chỉnh** của M1 cho từng file, không phải M1 gốc. Không so trực tiếp với số liệu của bài [1].
- Mới dùng 1 trong 8 chỉ số M1–M8.
- SZZ có sai số đã được biết đến: blame có thể trỏ nhầm khi code bị di chuyển hoặc định dạng lại, và nhãn từ khóa bỏ sót fix không ghi chữ "fix". GIRA giảm sai số bằng `-w -M -C`, các luật R1–R3, mẫu ngẫu nhiên đo tỷ lệ bỏ sót và nhãn của người, nhưng **không loại bỏ hoàn toàn**.
- Nhãn holdout v7 được duyệt có **tham khảo gợi ý của AI** (Claude, Codex), và người gắn nhãn chính quyết định cuối. Pilot A1 thì không dùng AI.
- Hướng QA mà thầy gợi ý (bảo mật, hiệu năng, logic nghiệp vụ, code do AI viết) **không** được hai bài này giải quyết trực tiếp. Đây là hướng phát triển.

## 6. Một câu để nói khi bảo vệ
> *"GIRA lấy ý tưởng relative churn của Nagappan và Ball để chọn đặc trưng, và dùng thuật toán SZZ của Śliwerski, Zimmermann và Zeller để gán nhãn file có lỗi. Cả hai đều được điều chỉnh cho file Python trên GitHub. Khi kiểm định trên dữ liệu mới, kết luận 'churn dự đoán lỗi' của bài thứ nhất được xác nhận: thứ tự churn bắt được 50–59% file sẽ cần sửa lỗi khi chỉ xem 20% số file, và các model học máy phức tạp hơn không vượt được nó."*

## 7. Tài liệu tham khảo
1. N. Nagappan and T. Ball, "Use of relative code churn measures to predict system defect density," in *Proc. 27th Int. Conf. on Software Engineering (ICSE)*, 2005, pp. 284–292. doi:10.1145/1062455.1062514.
2. J. Śliwerski, T. Zimmermann, and A. Zeller, "When do changes induce fixes?," in *Proc. Int. Workshop on Mining Software Repositories (MSR)*, 2005, pp. 1–5. doi:10.1145/1082983.1083147.
3. T. J. McCabe, "A complexity measure," *IEEE Transactions on Software Engineering*, vol. SE-2, no. 4, pp. 308–320, 1976. doi:10.1109/TSE.1976.233837.
