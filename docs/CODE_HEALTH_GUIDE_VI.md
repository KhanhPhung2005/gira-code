# Code Health và hotspot (thay cho risk_score trên giao diện)

Cập nhật 24/11/2026.

## 1. Vì sao có tính năng này
- `risk_score` (FR-07) là xác suất lỗi của từng file. Nó chỉ được bật khi pilot kiểm định PASS. Pilot A1 đã **FAIL** (đồng thuận 0,747; ECE 0,155), nên `risk_score` giữ `null`.
- Người dùng vẫn cần biết *"file này đáng lo đến mức nào"*. GIRA trả lời câu hỏi đó bằng một **điểm theo quy tắc**, giống cách các công cụ thương mại (ví dụ CodeScene) hiển thị điểm sức khỏe code. Điểm này **không phải xác suất** và **không cần pilot**, vì nó chỉ áp dụng quy tắc đã công bố lên các số đo có thật.

## 2. Cách tính điểm (`code-health-rules-v1`)
Bắt đầu từ 10 điểm, trừ điểm theo từng quy tắc, chặn trong khoảng [1, 10] và làm tròn 1 chữ số. Mỗi quy tắc chỉ xét **hàm tệ nhất** (hoặc cả file) và áp dụng **mức nặng nhất** đạt được.

| Quy tắc | Số đo | Ngưỡng → trừ |
|---|---|---|
| `COMPLEX_FUNCTION` | Độ phức tạp cyclomatic (McCabe [1]) cao nhất của một hàm (lấy từ kết quả scan) | ≥ 10 → −1; ≥ 15 → −2; ≥ 25 → −3 |
| `LONG_FUNCTION` | Số dòng của hàm dài nhất | ≥ 51 → −1; ≥ 101 → −2; ≥ 201 → −3 |
| `DEEP_NESTING` | Số cấp lồng `if/for/while/try/with/match` sâu nhất trong một hàm (`elif` không tính thêm cấp) | ≥ 4 → −1; ≥ 6 → −2 |
| `MANY_PARAMETERS` | Số tham số nhiều nhất của một hàm (không tính `self`/`cls`) | ≥ 6 → −0,5; ≥ 9 → −1 |
| `LARGE_FILE` | Số dòng code thực thi của file | ≥ 500 → −1; ≥ 1000 → −2 |
| `MANY_COMPLEX_FUNCTIONS` | Số hàm có độ phức tạp ≥ 10 | ≥ 3 → −1; ≥ 6 → −2 |

Mức: **healthy** (≥ 8), **warning** (4 đến dưới 8), **alert** (< 4).

**Nguồn gốc các ngưỡng**
- **Độ phức tạp** theo định nghĩa của McCabe [1]: với chương trình có cấu trúc, độ phức tạp cyclomatic bằng **số điểm quyết định + 1**.
  - GIRA tính đúng như vậy trong `backend/static_python.py` (lớp `Decisions`). Các điểm quyết định gồm `if`, biểu thức `if`, `for`, `while`, `except`, `assert`, các toán tử `and`/`or` và điều kiện trong comprehension. Đơn vị được ghi là `decision_count_plus_one`.
  - Ngưỡng **10** là giới hạn trên mà McCabe đề xuất cho một module. Ông gọi đó là con số hợp lý, không phải con số tuyệt đối.
  - Các mức **15** và **25** là mức nặng hơn do nhóm đặt. Ngưỡng 15 cũng là mặc định của cảnh báo `GIRA_COMPLEX_FUNCTION`.
- **Các ngưỡng còn lại** (độ dài hàm, độ sâu lồng, số tham số, kích thước file, số hàm phức tạp) **không** đến từ McCabe. Đó là quy ước bảo trì phổ biến mà nhóm chọn, ví dụ mặc định của các linter Python.
- Mọi ngưỡng đều được khóa phiên bản (`code-health-rules-v1`) và **chưa được hiệu chỉnh bằng dữ liệu lỗi**.

File không phân tích được cú pháp, hoặc không đọc được blob, thì **không có điểm**. Những file này được liệt kê trong `unavailable_files` kèm lý do.

## 3. Hotspot (`churn-top20-x-health-below-8-v1`)
- Hotspot là file nằm trong **top 20% churn chính thức** (`within_repo_top20_log_churn_v3`) **và** có điểm Code Health **dưới 8**. Đây là file vừa thay đổi nhiều vừa khó bảo trì, nên refactor hoặc review trước.
- Nếu repo là shallow clone (thiếu lịch sử), GIRA không có thứ tự churn, nên **không đánh dấu hotspot**: `hotspot = null`.

## 4. API
`GET /api/v1/scans/{scan_id}/code-health` (dùng Bearer token; với scan GitHub thì gọi `/github/{session}/…`).
- Trả về: `status = rule_based_not_validated`, `policy`, `hotspot_policy`, `thresholds`, `levels`, `hotspots`, `official_risk_score_enabled = false`.
- `files[]` gồm `path`, `score`, `level`, `hotspot`, `churn_top` và `findings[]` (`rule_id`, `penalty`, `value`, `threshold`, `function`, `line`).
- `unavailable_files[]`: những file không có điểm, kèm lý do.
- Backend đọc mọi blob đã ghim bằng **một** lệnh `git cat-file --batch`, và không bao giờ chạy code của repo. Kết quả được lưu đệm theo `scan_id`. Trên chính repo GIRA (55 file), một lần tính mất khoảng 0,25 giây.

## 5. Trên VS Code
- Tab **Analysis result**:
  - cột **Code health** (màu theo mức, ghi `· Hotspot` nếu là hotspot);
  - badge đếm số hotspot;
  - nút **Order by → Hotspots (churn + code health)**: hotspot lên trước (theo thứ tự churn), các file còn lại sắp theo điểm từ thấp đến cao.
- **Inspect** một file: hiện điểm, mức và từng lý do bị trừ điểm.
- **Code warnings**: dòng ngữ cảnh cấp file thêm `code health X/10 (level, rule-based)`, và thêm `HOTSPOT` nếu file là hotspot.
- **CSV** (schema `gira-report-csv-v4`) có thêm `code_health`, `code_health_level`, `hotspot` và `code_health_policy = code-health-rules-v1 (rule-based, not validated)`.

## 6. Giới hạn (phải ghi trong báo cáo)
- Đây là **quy tắc tự đặt**, theo các quy ước bảo trì phổ biến. Điểm **chưa được kiểm chứng** là có liên quan đến lỗi trong GIRA, nên không được viết là "dự đoán lỗi" hay "risk".
- Mỗi quy tắc chỉ xét hàm tệ nhất. Một file có nhiều hàm hơi phức tạp có thể bị trừ ít hơn mức người đọc cảm nhận.
- Chưa phát hiện code trùng lặp hay phụ thuộc vòng. Đây là hướng mở rộng.
- Thứ tự churn chính thức và ML rank_v6 thử nghiệm **không thay đổi**.

## 8. risk_score đã được ẩn (24/11/2026)
Theo quyết định của Phụng, `risk_score` không còn hiện cho người dùng ở bất kỳ đâu:
- không còn dòng Risk score ở tab Setup;
- không còn badge "official risk score" trong báo cáo;
- không còn câu về risk_score trên thẻ xác suất;
- không còn cột `risk_score` trong CSV v4;
- không còn cột Risk score trong báo cáo HTML dự phòng.

Phía backend giữ nguyên (`risk_scoring.py`, `research_labeling.py` và `--risk-score-enablement`), vì đó là file đóng băng của pilot A1 và cần giữ để kết quả pilot tái lập được. API vẫn trả `risk_score = null`. Việc hạ FR-07 trong Proposal (ví dụ ghi "Won't (this release), pilot A1 FAIL") cần mentor đồng ý.

## 7. Kiểm chứng
- `backend/tests/test_code_health.py`: 6 test (từng quy tắc, `elif`, `self`, chặn điểm, file lỗi cú pháp, hotspot, route và cache).
- `extension/test/code-health.test.cjs`: 3 test (kiểm tra hợp đồng dữ liệu và từ chối payload sai, CSV v4, dòng ngữ cảnh).
- Toàn bộ: pytest 263 passed / 2 skipped; extension 99/99; frontend tsc không lỗi.
- Nghiệm thu thủ công: **TC_ACC_16** trong `MANUAL_ACCEPTANCE_GUIDE_VI.md`.

## Tài liệu tham khảo
[1] T. J. McCabe, "A complexity measure," *IEEE Transactions on Software Engineering*, vol. SE-2, no. 4, pp. 308–320, 1976. doi:10.1109/TSE.1976.233837.
