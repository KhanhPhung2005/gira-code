# Xếp hạng review bằng ML (rank_v6, thử nghiệm): Đường A

Cập nhật 22/11/2026.

## 1. Tính năng làm gì
- Sau mỗi lần scan, backend dùng **model ML đã đóng băng `rank_v6`** để xếp hạng các file Python sản phẩm. File model là `backend/ml/rank_v6.json`, kiểm bằng sha256 `7b445a7f…`.
- Model là **pairwise learning-to-rank**: logistic regression học trên các cặp file, mỗi cặp gồm một file bị sửa lỗi và một file không. Dữ liệu huấn luyện là nhãn SZZ của 20 dự án Python mã nguồn mở (9.432 file, 678 file dương).
- Model dùng 3 feature, mỗi feature được đổi thành **hạng phần trăm trong cùng lần scan**:

  | Feature | Trọng số |
  |---|---|
  | `executable_loc` (kích thước code) | 2,255 |
  | `commits_365d` (số commit first-parent sửa file trong 365 ngày trước snapshot) | 1,544 |
  | `churn` | 1,165 |

- Điểm của file = Σ trọng số × hạng. File có điểm cao nên review trước. 20% file đầu được đánh dấu "ML top 20%".
- Mỗi file có **phần đóng góp** của từng feature, nên dashboard giải thích được *vì sao* file đứng cao.

## 2. Vì sao chỉ là "thử nghiệm"

| Holdout v6 (1.499 file, 87 dương, 10 repo) | recall@20% |
|---|---|
| Churn (thứ tự chính thức) | 0,586 |
| **rank_v6 (ML)** | **0,621** |
| Chênh lệch | +0,034, KTC 95% [−0,022; +0,098] |

Khoảng tin cậy có chứa 0, nên **chưa chứng minh được** ML tốt hơn churn (kết luận FAIL_KEEP_CHURN). Vì vậy:
- churn vẫn là thứ tự **mặc định và chính thức**;
- ML là **lựa chọn thêm**, ghi rõ `experimental_ml_ranking` và `official: false`;
- không có risk score (đã gỡ ngày 29/11/2026).

Muốn đưa ML lên làm thứ tự chính thức thì đi **Đường B**: giao thức v7, holdout mới.

## 3. API
`GET /api/v1/scans/{scan_id}/ml-ranking` (Bearer token; cũng có dưới `/github/{session}/…`).
- Trả về: `status`, `model`, `model_sha256`, `weights`, `evidence` (số liệu holdout v6), `files[]` (gồm `rank`, `priority`, `score`, `features`, `feature_percentiles`, `contributions`, `top_factor`), `unscored_files[]` (file test, docs, script, lý do `OUT_OF_SCOPE`).
- Lỗi:
  - `HISTORY_INCOMPLETE`: shallow clone;
  - `TOO_FEW_FILES`: ít hơn 3 file sản phẩm;
  - `RESCAN_REQUIRED`: scan bằng extractor cũ;
  - `MODEL_CHANGED`: file model bị sửa; route tự tắt chứ không trả xếp hạng sai.
- Báo cáo `/result` của scan **không đổi**.

## 4. Trên VS Code
- Tab **Analysis result** có badge "ML ranking available (experimental)" và công tắc **Order by: Churn (official) | ML rank_v6 (experimental)**.
- Bảng file có cột **ML rank (exp.)**. Khi chọn chế độ ML, có thêm cột **ML: main factors**, liệt kê feature theo mức đóng góp, kèm một đoạn giải thích trung thực về bằng chứng.
- CSV (schema `gira-report-csv-v3`) có thêm các cột `ml_rank`, `ml_top20`, `ml_score`, `ml_ranking_model`, `review_tier` và `review_tier_policy`. Thứ tự các dòng vẫn theo churn.
- Chú thích trong editor vẫn theo thứ tự churn chính thức.

## 5. Kiểm chứng
- **Cùng phép biến đổi với lúc chấm holdout:** điểm do `ml_ranking.py` tính trên toàn bộ 1.499 file holdout v6 khớp với pipeline `train_v6.matrix` + `within_rank`, sai khác tối đa 8,9·10⁻¹⁶.
- **`commits_365d` lấy từ báo cáo scan so với `features_v6`:** chạy trên máy nhóm bằng lệnh dưới đây. Kết quả ghi vào `outputs\ml_pilot\gira_holdout_v6_2026-11-17\reports\ml_ranking_backend_reproduction.json`. Đạt khi `verdict = REPRODUCED`.
  ```powershell
  python tools\verify_ml_ranking_v6.py
  ```
- Test tự động:
  - `backend/tests/test_ml_ranking.py`: 7 test, gồm cả test route;
  - `extension/test/ml-ranking.test.cjs` và thêm 1 test CSV.

## 6. Phân tầng review (churn + ML), cập nhật 24/11/2026
- Mục đích: cho QA biết nên xem file nào trước khi đọc **cả hai** thứ tự cùng lúc.

  | Tầng | Điều kiện | Ý nghĩa cho QA |
  |---|---|---|
  | **Tier 1** | Có trong top 20% churn **và** top 20% ML | Hai cách cùng đồng ý, nên review trước |
  | **Tier 2** | Chỉ có trong một bên (ghi rõ "churn only" hoặc "ML only") | Review tiếp theo. Với "ML only", xem cột yếu tố chính để biết vì sao |
  | **Tier 3** | Không có trong bên nào | Review sau cùng |
  | — | File test, docs hoặc script mà ML không xếp hạng, hoặc không có ML ranking | Không phân tầng |

- Trên dashboard: công tắc **Order by** có thêm nút **Review tiers (churn + ML)**, bảng file có cột **Review tier**, và có badge đếm số file Tier 1 và Tier 2. Trong cùng một tầng, file vẫn sắp theo thứ tự churn.
- Trong CSV: cột `review_tier` (1, 2, 3 hoặc trống) và `review_tier_policy = churn-top20-x-rank_v6-top20-tiers-v1`.
- **Giới hạn, phải ghi trong báo cáo:** phân tầng chỉ là **cách trình bày hai thứ tự đã có**, không phải model mới. Nó chưa được kiểm chứng trên holdout nào, nên không được viết là "tìm được nhiều lỗi hơn". Churn vẫn là thứ tự chính thức. rank_v6 vẫn là thử nghiệm (FAIL_KEEP_CHURN ở holdout v6 và v7). `risk_score` không đổi.
