# Quy trình xây dựng ML cho GIRA

> Tài liệu này ghi lại quy trình đã làm trong workspace, từ xác định bài toán đến tạo nhãn, trích xuất đặc trưng, huấn luyện, kiểm định và tích hợp vào GIRA. Hai hướng v5 và rank_v6 là hai nhánh khác nhau; không nên mô tả chúng như cùng một model.

## 1. Tóm tắt hướng ML của GIRA

GIRA thử nghiệm dự đoán ở **mức file Python**: trong một repository tại một commit snapshot, file nào có khả năng cần sửa lỗi trong 90 ngày tiếp theo hoặc nên được ưu tiên review.

Kết quả hiện được tách thành ba phần:

| Thành phần | Vai trò hiện tại | Cách hiểu |
|---|---|---|
| Churn ranking | Thứ tự review chính thức | Xếp hạng file theo lịch sử thay đổi; đây vẫn là thứ tự chính trong GIRA. |
| Xác suất v5 | Ước lượng xác suất theo file và theo repository | Mô hình thống kê đã fit tham số ngoại tuyến; chỉ chạy khi đã có đủ nhãn bug-fix đã xác nhận. |
| `rank_v6` | Thứ tự ML tùy chọn, thử nghiệm | Pairwise Logistic Regression xếp hạng file theo ba đặc trưng; chưa chứng minh tốt hơn churn nên không thay thứ tự chính thức. |

**Không huấn luyện model khi người dùng scan.** Việc tạo dữ liệu và fit model diễn ra ngoại tuyến. Backend chỉ nạp tham số/model JSON đã đóng băng và thực hiện suy luận.

## 2. Bước 1 — Chốt mục tiêu và đơn vị dự đoán

1. Chọn đơn vị là **file sản phẩm trong một repository-snapshot**, vì kết quả cần giúp developer chọn file để review trong VS Code.
2. Định nghĩa cửa sổ kết quả là 90 ngày sau snapshot: file được gắn dương nếu lịch sử sau snapshot cung cấp bằng chứng rằng file đó cần sửa lỗi trong khoảng này.
3. Giới hạn phạm vi vào code sản phẩm. File test, tài liệu, script và các đường dẫn ngoài phạm vi không được đánh đồng với file sản phẩm được chấm.
4. Giữ một baseline churn đơn giản để mọi model ML được so trực tiếp với cách xếp hạng GIRA đang dùng.

Đây là dự đoán ưu tiên review ở cấp file, không phải dự đoán lỗi cho từng dòng code, không phải tìm commit chính xác đã gây lỗi và cũng không phải đo số bug tuyệt đối của một dự án.

## 3. Bước 2 — Tạo snapshot và dataset có thể kiểm tra

Quy trình ngoại tuyến clone hoặc dùng bản sao các repository, chốt commit snapshot `S`, rồi trích xuất cây file và Git history đến đúng snapshot đó.

Đối với holdout v6, thời điểm snapshot được cố định trước cửa sổ 90 ngày. Dữ liệu chỉ được lấy sau khi cửa sổ kết quả kết thúc. Quy tắc loại repository được ghi trước: ví dụ clone thất bại, lịch sử không đầy đủ/quá lớn, không có bug-fix fragment đủ điều kiện hoặc quá ít file sản phẩm. Mỗi trường hợp bị loại có lý do; không thay repo tùy theo kết quả model.

Nguyên tắc chống leakage:

- Feature của một snapshot chỉ sử dụng commit có trước hoặc tại `S`.
- Nhãn có thể dùng lịch sử sau `S`, nhưng nhãn đó chỉ là target để huấn luyện/đánh giá; không đưa sự kiện sau `S` trở lại feature.
- Không mở kết quả holdout để chọn feature, trọng số hoặc ngưỡng. Holdout v6/v7 có giao thức và tiêu chí riêng, và chỉ được chấm sau bước duyệt nhãn.

**Dataset cuối của rank_v6:** train và validation v3 gộp thành 9.432 dòng file-snapshot, 678 dòng dương thuộc 20 repository. Holdout v6 có 1.499 file và 87 file dương; holdout v7 có 1.444 file và 98 file dương.

## 4. Bước 3 — Gán nhãn bug-fix

### 4.1. Nhánh xác suất v5

Policy nhãn v5 là `maintainer-fragment-bugfix-90d-v2`. Trong GIRA, người dùng xác nhận các commit ứng viên: commit có từ khóa sửa lỗi và một mẫu ngẫu nhiên các commit khác. Nhãn dương/âm được gắn ở cấp commit; file sản phẩm bị commit đó chạm được dùng để xây dựng quan sát theo thời gian.

Ứng viên trong luồng sản phẩm được tìm trong 360 ngày trước snapshot: lấy các commit có từ khóa bug-fix, cộng 20 commit chọn ngẫu nhiên để ước lượng các fix không ghi từ khóa. Người dùng gắn nhãn `bugfix` hoặc `not_bugfix`. Backend kiểm tra quyền push/maintain/admin của tài khoản GitHub trước khi nhận nhãn; nhãn và nhật ký được lưu vào SQLite cục bộ, không ghi nhãn lên GitHub.

### 4.2. Nhánh ranking rank_v6: nhãn SZZ ngoại tuyến

Policy huấn luyện là `szz-fragment-bugfix-90d-v6-r123`. `szz_labels_v6.py` mở rộng nhãn fragment theo cách truy ngược nguồn gốc lỗi (ý tưởng SZZ):

1. Tìm các commit sửa lỗi trong cửa sổ `(S, S + 90 ngày]`.
2. Đánh giá commit fix bằng tín hiệu ngữ nghĩa và cú pháp: maintainer bug-fix fragment, từ khóa fix/bug/regression/crash và tham chiếu issue. Từ khóa kiểu sửa typo, docs, lint, test… bị loại.
3. Với file bị sửa, xem các dòng bị xóa/thay đổi trong diff của fix; dùng `git blame` trên file cha của commit fix để xác định commit đã tạo dòng đó.
4. Nếu commit nguồn là tổ tiên của snapshot `S`, lỗi đã tồn tại tại snapshot và file có thể được gắn `POSITIVE`. Fix chỉ thêm code cũng có thể là positive vì lỗi có thể là thiếu chức năng/kiểm tra.
5. Áp dụng ba luật làm sạch: R1 loại file chỉ nhận code phụ trợ; R2 loại commit rối chạm hơn 20 file sản phẩm; R3 loại thư mục test như `tests_*` và `*_tests`.
6. Nguồn gốc sau snapshot, file hỗ trợ, commit rối và thư mục test thành `UNKNOWN` khi thích hợp; các dòng `UNKNOWN` bị loại khỏi train và chấm. `OBSERVED_NEGATIVE` chỉ có nghĩa chưa quan sát thấy fix đủ điều kiện theo policy, không chứng minh file không có lỗi.

SZZ chạy **ngoại tuyến để chuẩn bị dataset**, không chạy blame khi người dùng quét repository.

## 5. Bước 4 — Tạo feature không nhìn vào tương lai

`features_v6.py` thêm 18 feature vào dữ liệu gán nhãn. Feature được tính từ first-parent history trong 365 ngày trước hoặc tại snapshot; trường `inducing` phát sinh từ fix tương lai không được dùng làm feature.

Nhóm feature đã khảo sát gồm churn tuyệt đối/tương đối, số commit và churn theo cửa sổ 90/180/365 ngày, số tuần hoạt động, số fix trước snapshot, khoảng cách đến lần fix gần nhất, commit từng tạo dòng bị sửa và kích thước trung bình commit. Các tỷ lệ có mẫu số bằng 0 được để `null` kèm lý do, không tự ý thay bằng một số gây sai nghĩa.

Feature đơn biến được sàng lọc chỉ trên train + validation, không dùng holdout. Sàng lọc cho thấy kích thước file và churn tuyệt đối mạnh; một số feature SZZ mang thông tin bổ sung nhưng bản thân chúng không mạnh bằng churn. Vì vậy bước sàng lọc chỉ dùng để hình thành ứng viên, không phải bằng chứng cuối để chọn model.

**Ba feature được giữ cho model rank_v6 cuối:**

| Feature | Ý nghĩa |
|---|---|
| `churn` | Tổng dòng thêm và xóa trong history của file đến snapshot. |
| `executable_loc` | Kích thước code thực thi của file tại snapshot. |
| `commits_365d` | Số commit first-parent chạm file trong 365 ngày trước snapshot. |

Feature SZZ `fixes_365d` và `inducing_commits_365d` được thử ở model phụ `rank_v6_szz`, nhưng không nằm trong model rank_v6 được tích hợp.

## 6. Bước 5 — Chọn cách học và huấn luyện rank_v6

### 6.1. So sánh model trên train/validation

Trước khi đụng holdout, nhóm so các baseline và ứng viên như churn, kích thước file, Logistic Regression theo nhóm feature, Gradient Boosting, cách gộp thứ hạng và pairwise Logistic Regression. Đánh giá dùng **leave-one-repository-out**: mỗi lượt giữ toàn bộ một repo làm test, train bằng các repo còn lại; lặp cho từng repo. Cách này phù hợp hơn chia ngẫu nhiên từng file vì các file cùng repo có quan hệ và đặc tính chung.

### 6.2. Pairwise Logistic Regression

GIRA cần sắp thứ tự file trong từng repository, nên rank_v6 học so sánh cặp thay vì tối ưu một xác suất chung cho mọi repo:

1. Trong cùng một snapshot, tạo cặp `(file dương, file âm)`.
2. Chuyển từng feature thành thứ hạng phần trăm bên trong snapshot. Khi train, phép biến đổi gồm `log1p`, chuẩn hóa theo snapshot, giá trị thiếu thay bằng trung bình snapshot và xử lý ties bằng hạng trung bình.
3. Lấy tối đa 400 cặp mỗi snapshot, seed cố định `0`; tổng trọng số của mỗi repo được cân bằng để repo lớn không chi phối.
4. Fit Logistic Regression không intercept trên hiệu vector của cặp. Hệ số học được thể hiện mức đóng góp tương đối của mỗi feature vào thứ tự.
5. Sau chọn cấu hình bằng leave-repo-out, fit model cuối trên toàn bộ train + validation và ghi artifact JSON.

Trọng số đóng băng của `rank_v6`:

| Feature | Trọng số |
|---|---:|
| `churn` | 1,164654 |
| `executable_loc` | 2,255345 |
| `commits_365d` | 1,544451 |

Điểm trong một lần scan là tổng `trọng số × percentile rank`; điểm cao được review trước. Model chọn top 20% file theo chính sách rank_v6. Artifact có nhãn `candidate_not_validated` khi mới fit; chỉ thay trạng thái sản phẩm sau khi có kiểm định độc lập.

### 6.3. Kết quả chọn model cần diễn giải cẩn thận

Kết quả leave-repo-out là dữ liệu để chọn ứng viên, không thay thế holdout. Có nhiều model/biến thể được thử trên cùng train-validation nên có nguy cơ chọn được model trông tốt nhờ may mắn. Do đó lợi thế trong giai đoạn này không đủ để tuyên bố rank_v6 vượt churn.

## 7. Bước 6 — Đăng ký trước và đánh giá holdout

Trước khi mở dữ liệu holdout, nhóm ghi phiên bản model, snapshot, policy nhãn, tiêu chí loại repo, metric và ngưỡng quyết định vào protocol, rồi lưu SHA-256. Nhãn ứng viên holdout được người duyệt xem trước mà không xem điểm model. Script chấm từ chối chạy nếu chưa có quyết định duyệt hoặc dữ liệu đã bị thay đổi; holdout được chấm một lần theo protocol.

Metric chính cho quyết định ranking là `recall@20%`: trong mỗi snapshot, nếu review 20% file đầu thì bắt được bao nhiêu phần trăm file dương. Kèm theo đó là precision/F1@20%, AP, AUC trong repo, macro recall và bootstrap theo repo 4.000 lần để lập khoảng tin cậy cho chênh lệch rank_v6 − churn.

| Tập | Kết quả rank_v6 | Kết quả churn | Kết luận |
|---|---:|---:|---|
| Holdout v6: 1.499 file, 87 dương | Recall@20% = 0,621 | Recall@20% = 0,586 | Chênh +0,034; KTC 95% [−0,022; +0,098] chứa 0, chưa chứng minh ML hơn churn. `FAIL_KEEP_CHURN`. |
| Holdout v7: 1.444 file, 98 dương | Recall@20% ≈ 0,490 | Recall@20% = 0,500 | Chênh lệch không đạt ngưỡng không-kém-hơn đã đăng ký; KTC 95% [−0,086; 0,000]. `FAIL_KEEP_CHURN`. |

Vì vậy, churn giữ vai trò chính thức; `rank_v6` chỉ được trình bày như thứ tự thử nghiệm bổ sung. Không được diễn đạt hai kết quả này thành “ML tốt hơn churn”.

## 8. Bước 7 — Đóng băng và tích hợp vào backend

1. Lưu model rank_v6 thành JSON thuần, không chứa object `pickle`/`joblib`.
2. Ghi SHA-256 của artifact trong `backend/ml_ranking.py`; khi backend khởi động, hash phải khớp và danh sách feature phải đúng. Nếu sai, route ML tắt thay vì dùng model bị sửa.
3. Dùng hàm suy luận thuần Python trong `backend/ml_ranking.py`: lấy feature từ report scan, tính hạng phần trăm theo đúng phép biến đổi của lúc train, tính điểm, xếp hạng và đánh dấu top 20%.
4. Backend cung cấp riêng route ML `/api/v1/scans/{scan_id}/ml-ranking`; route churn `/review-priority` vẫn là thứ tự chính thức. Báo cáo scan đã lưu không bị ghi đè bởi kết quả ranking.
5. Frontend hiển thị rõ `rank_v6 (experimental)`; phần giải thích hiển thị đóng góp feature. File ngoài phạm vi được trả là unscored thay vì gán điểm giả.
6. Chạy `tools/verify_ml_ranking_v6.py` để xác nhận phép suy luận backend tái tạo được kết quả holdout; kết quả lưu `REPRODUCED` trong evidence.

**Lệnh tham khảo để tái lập nhánh rank_v6** (chạy trong thư mục artifact tương ứng, giữ nguyên protocol và các file đầu vào):

```powershell
cd D:\CAPSTONE\outputs\ml_pilot\gira_szz_labels_v6_2026-11-15
python train_rank_v6.py loro
python train_rank_v6.py final
cd D:\CAPSTONE\gira-code-develop
python tools\verify_ml_ranking_v6.py
```

Không chạy lại lệnh chấm holdout chỉ để thử; protocol quy định holdout chỉ được chấm một lần. Khi cần kiểm tra code pipeline, dùng chế độ pipeline-test được ghi trong protocol tương ứng hoặc bản sao đã mở.

## 9. Nhánh riêng — Xác suất defect v5

v5 không phải rank_v6 và không dùng trọng số rank_v6. Đây là mô hình thống kê hiệu chỉnh xác suất repository và phân bổ xác suất file theo churn.

1. Dùng các commit bug-fix đã được người dùng xác nhận trong 360 ngày trước snapshot; 20 commit ngẫu nhiên giúp ước lượng số fix có thể bị bỏ sót do không có từ khóa.
2. Chia lịch sử thành bốn cửa sổ 90 ngày. Với mỗi cửa sổ, ước lượng tỷ lệ file của repo tham gia bug-fix; làm trơn bằng prior toàn cục `mu0` và hệ số co `m`.
3. Chuẩn hóa churn file bằng `log1p` và z-score trong repo. Hệ số `beta` chuyển khác biệt churn thành xác suất tương đối, với intercept được tìm sao cho trung bình xác suất file bám vào tỷ lệ repo.
4. Tạo khoảng dự đoán 90% cho tỷ lệ repo bằng beta-binomial, dùng `phi` và 4.000 lần rút mẫu với seed cố định.
5. Fit và đóng băng bộ tham số trên các tập dữ liệu đã mở trước holdout v5: `mu0 ≈ 0,08618`, `m = 2`, `beta ≈ 1,32011`, `phi = 8`. Artifact là `v5_params.json`; hash được kiểm tra ở runtime.
6. Đánh giá trên holdout v5 riêng gồm 13 repo, 1.471 file và 77 file dương: H1–H4 đạt; H5 tái tạo trên máy nhóm được ghi nhận là `REPRODUCED`. Vì đã đạt các gate của giao thức v5, endpoint xác suất được bật trong luồng sản phẩm.

Để tính xác suất, backend vẫn cần nhãn lịch sử đủ theo policy. Model không huấn luyện lại từ GitHub trong mỗi lần scan; nhãn mới chỉ được lưu/kiểm tra theo luồng xác nhận đã thiết kế.

## 10. Nhánh pilot LR cũ — không nhầm với model đang phục vụ

Trong repo còn script `backend/ml/train_pilot.py`. Script này đọc workbook Features v3, lọc dòng được duyệt/đủ điều kiện, fit pipeline median-imputation + StandardScaler + Logistic Regression và xuất joblib cùng manifest. Chính manifest ghi `pilot_not_validated` và `evaluation: none; no independent temporal test`.

Đây là pilot phục vụ thử nghiệm pipeline, **không** phải rank_v6, không phải xác suất v5 và không được mô tả như model đã qua kiểm định hoặc model ranking chính thức.

## 11. Những điều cần nói đúng trong báo cáo/bảo vệ

- Churn là thứ tự review chính thức; ML rank_v6 là bổ sung thử nghiệm vì holdout chưa chứng minh cải thiện hoặc không-kém-hơn theo ngưỡng đã đăng ký.
- Xác suất v5 là nhánh riêng đã qua H1–H4 và tái tạo H5; nó không biến rank_v6 thành model thắng churn.
- Nhãn SZZ huấn luyện được tạo ngoại tuyến từ fix tương lai và nguồn gốc dòng code; nhãn sản phẩm do người dùng xác nhận được lưu cục bộ sau xác minh quyền GitHub.
- Chỉ dùng đặc trưng có sẵn tại snapshot; commit sau snapshot chỉ phục vụ tạo target/evaluate.
- File test/docs/script ngoài phạm vi không được xem như file sạch; chúng được đánh dấu unscored hoặc loại theo policy.
- Model không phát hiện chắc chắn “file đang có bug”. Nó xếp thứ tự/ước lượng theo dữ liệu lịch sử và có sai số, mất cân bằng lớp, giới hạn theo nhóm repo và policy gán nhãn.

## 12. Tài liệu và artifact gốc để đối chiếu

**Trong source repo:**

- `backend/ml_ranking.py` — suy luận rank_v6 và bằng chứng holdout.
- `backend/bugfix_labels.py` — candidate labels, xác suất v5 và hàm lịch sử.
- `backend/label_routes.py`, `backend/scoring_routes.py` — API xác nhận nhãn/xác suất và API ranking.
- `backend/ml/rank_v6.json`, `backend/ml/v5_params.json` — artifact runtime đã đóng băng.
- `docs/ML_RANKING_GUIDE_VI.md` — cách sử dụng ranking ML trong giao diện.
- `docs/ML_DO_CHINH_XAC_HOLDOUT_V6_V7.md` — metric chi tiết và cách diễn giải.
- `docs/AP_DUNG_HAI_BAI_BAO_CK022.md` — cơ sở phương pháp churn và SZZ.
- `docs/BUGFIX_LABELS_GUIDE_VI.md` — luồng gắn nhãn và xác suất v5.

**Artifact nghiên cứu trong workspace** (nằm ngoài repository source):

- `D:\CAPSTONE\outputs\ml_pilot\gira_szz_labels_v6_2026-11-15\README_BUOC1_SZZ_VI.md` — nhãn SZZ.
- `D:\CAPSTONE\outputs\ml_pilot\gira_szz_labels_v6_2026-11-15\README_BUOC2_FEATURE_VI.md` — feature.
- `D:\CAPSTONE\outputs\ml_pilot\gira_szz_labels_v6_2026-11-15\README_BUOC3_TRAIN_VI.md` — chọn model/train.
- `D:\CAPSTONE\outputs\ml_pilot\gira_holdout_v6_2026-11-17\PROTOCOL_v6_2026-11-17.md` và `D:\CAPSTONE\outputs\ml_pilot\gira_holdout_v7_2026-11-22\PROTOCOL_v7_2026-11-22.md` — protocol holdout.
- `D:\CAPSTONE\outputs\ml_pilot\gira_defect_probability_v5_2026-11-14\PROTOCOL_defect_probability_v5_2026-11-14.md` — protocol fit/kiểm định xác suất v5.

