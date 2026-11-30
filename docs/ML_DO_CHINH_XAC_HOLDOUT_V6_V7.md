# Độ chính xác chi tiết trên holdout v6 và v7 (tính lại ngày 29/11/2026)

**Loại phân tích:** mô tả, **sau khi đã chấm (post-hoc)**, chỉ đọc. Không chấm lại holdout. Kết luận đã công bố (**FAIL_KEEP_CHURN** ở cả hai holdout) **không đổi**.

**Cách làm**
- Gọi lại đúng các hàm của pipeline đã đóng băng: `train_v6.matrix`, `within_rank`, thứ tự sắp xếp trong `snapshot_metrics`, và `score_holdout_v7.apply_review`. Model lấy từ `models/rank_v6.json` và `rank_v6_szz.json`.
- Trong mỗi repo-snapshot, đánh dấu **20% file điểm cao nhất** là "dự đoán có lỗi".
- So với nhãn: file **thật sự cần sửa lỗi trong 90 ngày** sau snapshot.
- Script và kết quả: `D:\CAPSTONE\outputs\ml_pilot\posthoc_accuracy_2026-11-29\` (`exact_accuracy.py` sha256 `fddcb4d3…`, `exact_accuracy_result.json` sha256 `8c8e2647…`).

**Kiểm chứng:** recall@20% và precision@20% tính lại **khớp chính xác** (sai khác < 10⁻⁹) với `holdout_v6_result.json` và `holdout_v7_result.json`, cho cả churn, rank_v6 và rank_v6_szz.

---

## 1. Holdout v6: 1.499 file, 87 file lỗi (5,8%), 23 repo

| Model | TP | FP | FN | TN | **Accuracy** | Precision | **Recall** | F1 | Specificity | Balanced acc. |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Churn (chính thức) | 51 | 260 | 36 | 1.152 | **80,25%** | 16,40% | **58,62%** | 25,63% | 81,59% | 70,10% |
| rank_v6 (ML, đang dùng thử nghiệm) | 54 | 257 | 33 | 1.155 | **80,65%** | 17,36% | **62,07%** | 27,14% | 81,80% | 71,93% |
| rank_v6_szz (chỉ báo cáo) | 56 | 255 | 31 | 1.157 | **80,92%** | 18,01% | **64,37%** | 28,14% | 81,94% | 73,15% |
| Đoán "mọi file đều sạch" | 0 | 0 | 87 | 1.412 | **94,20%** | — | 0% | 0% | 100% | 50,00% |

## 2. Holdout v7: 1.444 file, 98 file lỗi (6,8%), 25 repo, đã loại 6 fix bị người duyệt bác

| Model | TP | FP | FN | TN | **Accuracy** | Precision | **Recall** | F1 | Specificity | Balanced acc. |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Churn (chính thức) | 49 | 250 | 49 | 1.096 | **79,29%** | 16,39% | **50,00%** | 24,69% | 81,43% | 65,71% |
| rank_v6 | 48 | 251 | 50 | 1.095 | **79,16%** | 16,05% | **48,98%** | 24,18% | 81,35% | 65,17% |
| rank_v6_szz (chỉ báo cáo) | 49 | 250 | 49 | 1.096 | **79,29%** | 16,39% | **50,00%** | 24,69% | 81,43% | 65,71% |
| Đoán "mọi file đều sạch" | 0 | 0 | 98 | 1.346 | **93,21%** | — | 0% | 0% | 100% | 50,00% |

Bảng tính trên **toàn bộ file**. Báo cáo gốc tính precision chỉ trên các repo có ít nhất một file lỗi, nên precision trong báo cáo cao hơn: v6 khoảng 21–23%, v7 khoảng 21–22%. Recall thì giống nhau ở cả hai cách.

---

## 3. Đọc kết quả
- **Accuracy khoảng 79–81%** với mọi model, nhưng **thấp hơn** mức "đoán mọi file đều sạch" (93–94%). Lý do là chỉ 6–7% file có lỗi. Vì vậy accuracy **không phải** chỉ số phù hợp, và không dùng để kết luận.
- **Recall@20%** là chỉ số chính. Chỉ review 20% số file, GIRA bắt được **50–62%** file lỗi. Chọn ngẫu nhiên chỉ được khoảng 20%.
- **Balanced accuracy 65–73%** (đoán bừa là 50%) cho thấy các model có khả năng phân biệt thật, sau khi đã bù cho việc lệch lớp.
- **Precision khoảng 16–18%:** cứ khoảng 6 file được đánh dấu thì 1 file thật sự cần sửa lỗi. Con số này gấp khoảng 3 lần tỷ lệ nền 6–7%.
- **ML và churn gần như ngang nhau.** v6: ML hơn 3 file lỗi trên 87. v7: ML kém 1 file trên 98. Chênh lệch này không đủ để thay churn, đúng như kết luận đã công bố (FAIL_KEEP_CHURN).

## 4. Câu dùng trong báo cáo
> *Trên hai holdout chưa từng thấy (2.943 file, 185 file lỗi, 22 repo có lỗi), khi đánh dấu 20% file mỗi repo, thứ tự churn đạt recall 50,0–58,6%, precision 16,4% và balanced accuracy 65,7–70,1%; rank_v6 đạt recall 49,0–62,1%. Accuracy (79–81%) thấp hơn mức đoán "mọi file đều sạch" (93–94%) vì dữ liệu lệch lớp mạnh, nên nhóm đánh giá bằng recall@20%, precision@20% và balanced accuracy.*

---

## 5. Recall theo mức review và tác dụng của thêm data (thăm dò ngày 30/11/2026)

**Loại phân tích:** thăm dò, post-hoc, **không phải kiểm định**. Kết luận FAIL_KEEP_CHURN không đổi.
Script và kết quả: `D:\CAPSTONE\outputs\ml_pilot\exploratory_pooled_2026-11-30\` (`explore_pooled.py`, `explore_pooled_result.json`, báo cáo `KET_QUA_THAM_DO_2026-11-30.md`).

**Dữ liệu:** gộp train, validation và holdout v2–v7 (v6/v7 áp dụng quyết định của người duyệt): **15.961 dòng, 1.064 file lỗi, 97 repo**. Đánh giá bằng leave-one-repository-out.

### 5.1 Recall theo mức review
| Review | Churn (chính thức) | rank_v6 |
|---:|---:|---:|
| 10% | 32,4% | 34,0% |
| 20% | 50,3% | 53,6% |
| 30% | 66,2% | 68,2% |
| 40% | 75,7% | 78,5% |
| 50% | 83,2% | 85,7% |
| 60% | 90,4% | 91,3% |

**Muốn bắt khoảng 80% số file lỗi thì phải review khoảng 40–50% số file.** Ở mức review 20%, trần thực tế khoảng 50–54%.

### 5.2 Thêm data có giúp không?
Lấy cùng 20 repo gốc làm tập kiểm tra: model học trên dữ liệu gộp (thêm 57% số file lỗi) so với model học trên 20 repo gốc chỉ thay đổi recall@20% trong khoảng ±1 điểm (churn 49,8% → 49,8%; rank_v6 51,9% → 52,6%; gbm_all 49,2% → 48,5%). **Giới hạn nằm ở tín hiệu của các feature lịch sử Git, không nằm ở lượng data.**

### 5.3 Câu dùng trong báo cáo
> *An exploratory leave-repository-out analysis over all labelled data (97 repositories, 1,064 positive files) found that adding 57% more positives did not change recall@20% on the original 20 repositories (±1 point). Recall grows with the review budget: churn catches 50.3% of later-fixed files at 20% of the files and 83.2% at 50% (rank_v6: 53.6% and 85.7%), so catching about 80% requires reviewing 40-50% of the files. These figures are exploratory and do not change the published verdicts.*
