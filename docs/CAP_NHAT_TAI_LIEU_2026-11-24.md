# Cập nhật tài liệu đồ án theo code ngày 24/11/2026 (develop `9fa7c98`)

> **Cập nhật 29/11/2026:** `risk_score` đã bị gỡ khỏi dự án. Backend không còn `risk_scoring.py`, `research_labeling.py`, cờ `--risk-score-enablement` hay `--research-labeling`. API không còn trường `risk_score`/`official_risk_score_enabled`. FR-07 nay là Code Health và hotspot. Các đoạn nói về risk_score bên dưới chỉ còn giá trị lịch sử.


File này liệt kê **nội dung cần sửa** trong từng tài liệu: Proposal v1.2, SRS, SDD, Test Plan/Report và User Manual. Proposal viết bằng tiếng Anh, nên đoạn để dán vào cũng viết bằng tiếng Anh; phần hướng dẫn viết bằng tiếng Việt.

Mọi con số đều lấy từ worklog và kết quả chạy thật. Những mục **cần mentor duyệt** được đánh dấu ⚠.

---

## 0. Tóm tắt thay đổi so với Proposal v1.2

| Thay đổi | Ảnh hưởng tài liệu |
|---|---|
| Pilot FR-07 chạy theo amendment A1 (repo public, nhãn research) và **chấm một lần ra FAIL** | Proposal FR-07 và phần kết quả; Test Report |
| `risk_score` **bị ẩn khỏi mọi giao diện và khỏi CSV**; backend giữ nguyên vì file đóng băng của pilot | ⚠ Proposal FR-07 (cần mentor duyệt); SRS; User Manual |
| **Code Health 1–10 và hotspot** (theo quy tắc, không phải xác suất) thay vai trò của risk_score trên giao diện | Proposal FR-08 và FR-17; SRS (yêu cầu mới); SDD (component mới); User Manual |
| **Phân tầng review** (churn top 20% × rank_v6 top 20%) | SRS; User Manual |
| Code warnings: **4 quy tắc** (thêm unreachable code và nested test), kèm **ngữ cảnh cấp file** | Proposal FR-20; User Manual |
| Thẻ xác suất v5 ghi rõ kết quả pilot A1 (ECE 0,155) | Proposal NFR-06; User Manual |
| CSV lên `gira-report-csv-v4`: thêm cột ML, tầng, Code Health; bỏ `risk_score` | Proposal FR-11; SRS; User Manual |
| **CI GitHub Actions** | Proposal NFR-08; Test Report |
| Holdout v7 (Đường B) cho ML: FAIL_KEEP_CHURN | Test Report; báo cáo ML |

---

## 1. Proposal v1.2: bảng FR/NFR (thay các dòng tương ứng)

| ID | Cột "Status" mới (dán vào) |
|---|---|
| **FR-07** ⚠ | Not delivered in this release. The hash-checked enablement gate is implemented, and the preregistered pilot was run under amendment A1 (4 public repositories, research labels). It was scored once and **failed**: agreement 0.747 (needs ≥ 0.80), ECE 0.155, interval coverage 3/4 repositories, repository error 0.1469 vs 0.1463 for the constant. risk_score is therefore hidden from the UI and the CSV; the backend still returns null. Proposed priority change: Must → Won't (this release), pending mentor approval. |
| **FR-08** | Implemented. Official order: within_repo_top20_log_churn_v3 (evaluated on holdout v6). Additional views: experimental rank_v6 ML ranking, review tiers (churn top 20% × ML top 20%), and rule-based Code Health 1–10 with hotspots (churn top 20% and health below 8). None of these is a probability. |
| **FR-11** | Implemented. gira-report-csv-v4 (RFC 4180, UTF-8 BOM, formula-injection guard): file, function and warning rows with review rank, ML rank, review tier, code health, level, hotspot and the policy of each; no risk_score column. |
| **FR-17** | Implemented. Each value is labelled as measurement, rule, evaluated ranking, experimental ranking or validated-on-holdout probability. Code Health is labelled rule-based and not validated. The v5 probability card states both holdout v5 (ECE 0.018) and pilot A1 (ECE 0.155). |
| **FR-19** | Implemented. Push/maintain/admin users label commits (research mode exists only for the pilot and never feeds a probability in normal mode); v5 probability with a 90% interval, shown as a rough estimate after pilot A1. |
| **FR-20** | Implemented. Four snapshot rules: GIRA_SYNTAX_ERROR, GIRA_COMPLEX_FUNCTION (threshold 15), GIRA_UNREACHABLE_CODE and GIRA_NESTED_TEST, in the editor and Problems panel; each warning carries file-level context (review tier, churn and ML rank, code health). Hidden when text differs from the snapshot. |
| **NFR-06** | Measurements, rules, evaluated ranking, experimental ranking and probabilities are labelled separately. risk_score is not shown because its pilot failed. Code Health is marked rule-based, not validated. |
| **NFR-08** | Separate extraction, API contracts, persistence and clients; pinned dependencies and schema regression tests. GitHub Actions runs backend pytest, dashboard type check/build, extension tests and a VSIX build on pull requests and pushes to main/develop. |

**Đoạn thay câu về FR-07 ở phần giới thiệu và kết quả** (dán vào chỗ nói "official risk_score has its own preregistered pilot"):

> The official risk_score (FR-07) was gated by a preregistered pilot. Because the team had no three Python repositories with push rights and enough history, amendment A1 ran the same gates on four public repositories with research labels. The pilot was scored once and failed both gates (agreement 0.747 < 0.80; ECE 0.155 > 0.10; coverage 3/4; no gain over the constant). Following the protocol, there was no re-scoring or threshold change: risk_score stays disabled and is not shown. To answer "which files deserve attention" without an unvalidated probability, GIRA shows a rule-based Code Health score (1–10) and hotspots next to the evaluated churn ranking.

---

## 2. SRS: bổ sung

### 2.1 Yêu cầu chức năng mới (gắn vào FR-08 và FR-17)
> **FR-08b Code Health and hotspots.** For every Python file of a completed scan the system shall compute a rule-based Code Health score from 1 to 10 (policy code-health-rules-v1) and a level (healthy ≥ 8, warning ≥ 4, alert < 4), list each penalty with rule, value, threshold, function and line, and mark a file as a hotspot when it is in the official churn top 20% and its score is below 8 (policy churn-top20-x-health-below-8-v1). Files whose source cannot be read or parsed get no score and a reason. Hotspots are not marked when the history is incomplete. The score shall never be presented as a defect probability or written to risk_score.

Các quy tắc (đưa vào phụ lục):

| Rule | Measure | Thresholds → penalty |
|---|---|---|
| COMPLEX_FUNCTION | highest McCabe cyclomatic complexity of a function (decision points + 1) [McCabe 1976] | ≥ 10 → 1; ≥ 15 → 2; ≥ 25 → 3 |
| LONG_FUNCTION | longest function in lines | ≥ 51 → 1; ≥ 101 → 2; ≥ 201 → 3 |
| DEEP_NESTING | deepest if/for/while/try/with/match nesting in a function (elif not counted) | ≥ 4 → 1; ≥ 6 → 2 |
| MANY_PARAMETERS | most parameters of a function (self/cls excluded) | ≥ 6 → 0.5; ≥ 9 → 1 |
| LARGE_FILE | executable lines of code | ≥ 500 → 1; ≥ 1000 → 2 |
| MANY_COMPLEX_FUNCTIONS | functions with complexity ≥ 10 | ≥ 3 → 1; ≥ 6 → 2 |

Câu tiếng Anh để dán ngay dưới bảng:
> *Function complexity follows McCabe's cyclomatic complexity, computed as decision points + 1 (`backend/static_python.py`, unit `decision_count_plus_one`) [McCabe 1976]. The first penalty threshold, 10, is the upper limit McCabe suggested for a module; the stricter steps (15, 25) and the thresholds of the other rules are team-chosen maintainability conventions. All thresholds are versioned as code-health-rules-v1 and were not calibrated against defect data.*

### 2.2 Yêu cầu cần sửa
- **FR-07:** ghi trạng thái như mục 1. Bỏ mọi yêu cầu *hiển thị* risk_score. ⚠
- **FR-11:** thay "CSV v1" bằng "CSV v4", kèm danh sách cột ở mục 2.4.
- **FR-20:** thay "2 quy tắc" bằng "4 quy tắc" và thêm "ngữ cảnh cấp file".

### 2.3 API (bổ sung vào bảng API)
| Method | Path | Mô tả |
|---|---|---|
| GET | `/api/v1/scans/{scan_id}/code-health` | Code Health và hotspot của một scan đã hoàn tất. Trả về `status = rule_based_not_validated`, `policy`, `hotspot_policy`, `thresholds`, `levels`, `hotspots`, `files[]` (path, score, level, hotspot, churn_top, findings[]), `unavailable_files[]`, và `official_risk_score_enabled = false`. Lỗi: `SCAN_NOT_FOUND` 404, `RESULT_NOT_READY` 409, `RESCAN_REQUIRED` 409 |
| GET | `/api/v1/scans/{scan_id}/ml-ranking` | (đã có) rank_v6, thử nghiệm |
| GET | `/api/v1/health` | thêm các trường `defect_probability`, `ml_ranking`, `labeling_mode`, `official_risk_score`, `risk_score_policy` |

### 2.4 CSV `gira-report-csv-v4` (thứ tự cột)
`record_type, file_path, function_name, start_line, end_line, review_rank, review_top20, ml_rank, ml_top20, ml_score, review_tier, code_health, code_health_level, hotspot, churn, added_lines, deleted_lines, touching_commits, contributor_count, recency_days, loc, relative_churn, function_count, max_complexity, raw_complexity, function_priority_percentile, pilot_score, warning_code, warning_message, missing_flags, scan_id, revision, full_commit_hash, data_source, feature_schema_version, result_schema_version, history_policy, history_complete, file_priority_policy, ml_ranking_model, review_tier_policy, code_health_policy, function_priority_policy, csv_schema`

Thay đổi so với v2: thêm `review_tier`, `code_health`, `code_health_level`, `hotspot`, `review_tier_policy` và `code_health_policy`; **bỏ `risk_score`**. Các dòng vẫn sắp theo thứ tự churn chính thức.

---

## 3. SDD: bổ sung

### 3.1 Component mới
- **`backend/code_health.py`:** hàm thuần, chỉ dùng thư viện chuẩn và `ast`.
  - `file_health(content, functions, executable_loc)` chấm một file. Độ phức tạp và độ dài lấy từ bản ghi hàm của scan, độ sâu lồng và số tham số lấy từ `ast`.
  - `code_health(report, sources, churn_top)` chấm cả scan và đánh dấu hotspot.
- **Route** `code-health` trong `backend/sprint2_api.py`:
  - đọc mọi blob đã ghim bằng **một** `git cat-file --batch` (`GitReader.run(..., stdin=...)`), không bao giờ chạy code của repo;
  - lấy cờ churn top 20% từ `review_priority(report)`;
  - cache theo `scan_id` (tối đa 8 scan, vì scan đã hoàn tất thì không đổi).
- **Extension:**
  - `fetchCodeHealth` (`client.ts`) kiểm tra hợp đồng chặt và từ chối mọi payload tự nhận là xác suất hay risk_score;
  - `fileContext.ts` ghép tầng, hạng churn, hạng ML và Code Health vào dòng ngữ cảnh của code warnings;
  - `csv.ts` xuất v4.
- **Dashboard:** cột Code health, chế độ Order by Hotspots, lý do trừ điểm ở Inspect.

### 3.2 Quyết định thiết kế
| Quyết định | Lý do |
|---|---|
| Dùng điểm theo quy tắc, không dùng ML, để thay risk_score trên giao diện | Pilot A1 FAIL; một điểm theo quy tắc công khai không cần kiểm định xác suất, giống cách các công cụ thương mại (CodeScene Code Health) làm |
| Độ phức tạp theo McCabe, ngưỡng đầu là 10 | Định nghĩa chuẩn và được trích dẫn rộng rãi; 10 là giới hạn McCabe đề xuất. Các ngưỡng khác là quy ước nhóm chọn, có version và chưa hiệu chỉnh bằng dữ liệu |
| Mỗi quy tắc chỉ xét hàm tệ nhất | Đơn giản, giải thích được; bất lợi là file có nhiều hàm hơi phức tạp bị trừ ít |
| Hotspot dựa trên thứ tự churn chính thức, không dựa trên ML | Churn là thứ tự duy nhất đã được đánh giá trên holdout |
| Giữ backend risk_score và chế độ research | `risk_scoring.py` và `research_labeling.py` là file đóng băng của pilot A1 (PROTOCOL.sha256); cần giữ để kết quả tái lập được |
| Đọc blob bằng `cat-file --batch` | Trên 55 file: 3,7 s → 0,25 s; với 2.000 file thì cách cũ sẽ vượt thời gian chờ |

### 3.3 Giới hạn đã biết (ghi trong SDD và báo cáo)
- Hàm lồng bên trong được tính vào độ dài của hàm bao ngoài (ví dụ `create_app` được tính 254 dòng).
- File test cũng được chấm điểm và có thể thành hotspot.
- Chưa phát hiện code trùng lặp hay phụ thuộc vòng.

---

## 4. Test Plan / Test Report: số liệu cập nhật

### 4.1 Test tự động (bản develop `9fa7c98`)
| Bộ test | Kết quả |
|---|---|
| Backend `pytest backend/tests` | **263 passed, 2 skipped** (2 test symlink chỉ chạy trên Linux) |
| Extension `npm test` (biên dịch và chạy `node --test`) | **99/99** |
| Dashboard `tsc --noEmit` và `build:extension` | Không lỗi |
| Đóng gói VSIX (`tools/build_connected_vsix.py`) | Build được, có kiểm tính toàn vẹn |
| CI GitHub Actions (`.github/workflows/ci.yml`) | Chạy khi có PR hoặc push vào main/develop. **Lần chạy đầu: push develop `9fa7c98`, cần xem kết quả trên tab Actions** |

### 4.2 Đánh giá ML và kiểm định (đã đăng ký trước, chấm một lần)
| Đợt | Mục tiêu | Kết quả |
|---|---|---|
| Holdout v5 (13 repo, nhãn tự động) | Xác suất v5 hiệu chỉnh tốt | Đạt: ECE 0,018; khoảng 90% chứa tỷ lệ thật ở 13/13 repo |
| Holdout v6 (1.499 file, 87 dương, 10 repo) | rank_v6 tốt hơn churn | recall@20% 0,621 so với 0,586; Δ +0,034, KTC [−0,022; +0,098] → **FAIL_KEEP_CHURN**. Churn so với ngẫu nhiên: 0,586 so với 0,203 (phân tích sau, không đăng ký trước) |
| Holdout v7 (1.444 file, 98 dương, 12 repo) | rank_v6 không kém churn (N1: cận dưới > −0,03) | 0,490 so với 0,500; KTC [−0,086; +0,000] → N1 trượt, N2 đạt (AP 0,739 so với 0,723) → **FAIL_KEEP_CHURN** |
| Pilot A1 (4 repo public, 190 commit duyệt mù) | risk_score chính thức | Đồng thuận 0,747 (kappa 0,451); ECE 0,155; coverage 3/4; MAE 0,1469 so với 0,1463 → **FAIL** |

### 4.3 Nghiệm thu thủ công
TC_ACC_01 → TC_ACC_16 trong `docs/MANUAL_ACCEPTANCE_GUIDE_VI.md`. **Chưa thực hiện**: cần người chạy trên VS Code, chụp ảnh và điền bảng tổng hợp. TC_ACC_16 là test cho Code Health và hotspot.

---

## 5. User Manual: các mục cần thêm hoặc sửa

1. **Tab Analysis result: các badge**
   - REAL GIT hoặc SAMPLE DATA;
   - Review priority (top 20% churn);
   - ML ranking (experimental);
   - Code health (rule-based): N hotspots;
   - Review tiers.

   Không còn badge risk score.
2. **Order by:**
   - *Churn (official)*: thứ tự mặc định;
   - *ML rank_v6 (experimental)*;
   - *Review tiers (churn + ML)*: Tier 1 là cả hai cùng đánh dấu, Tier 2 là một bên, Tier 3 là không bên nào;
   - *Hotspots (churn + code health)*: hotspot lên trước, rồi đến các file điểm thấp.
3. **Code Health:**
   - đọc điểm 1–10 và màu theo mức;
   - bấm **Inspect** để xem lý do bị trừ điểm (hàm, dòng, giá trị, ngưỡng);
   - ghi rõ đây là quy tắc, không phải xác suất lỗi.
4. **Code warnings:**
   - 4 loại cảnh báo;
   - mỗi cảnh báo có dòng "File-level context" (tầng, hạng, Code Health, HOTSPOT);
   - danh sách chọn file sắp Tier 1 trước;
   - cảnh báo tự ẩn khi code đã khác bản đã scan.
5. **Xác suất v5 (tab Labels):** cần gắn nhãn trước. Thẻ có badge *NOT CALIBRATED IN HUMAN-LABEL PILOT A1*, nên coi con số là ước lượng thô.
6. **Xuất CSV:** schema v4, danh sách cột như mục 2.4.
7. **Tab Setup:** hai dòng trạng thái là *Defect probability v5* và *ML ranking rank_v6*.

---

## 6. Đoạn gửi mentor ⚠ (Phụng chỉnh lời trước khi gửi)

> Kính gửi thầy/cô,
>
> Nhóm C1SE.74 (GIRA) xin báo cáo kết quả FR-07 và đề xuất điều chỉnh phạm vi.
>
> **1. Kết quả pilot FR-07.** Nhóm không có đủ 3 repo Python có quyền push và lịch sử đủ dài, nên đã chạy pilot theo amendment A1. Amendment này chỉ đổi nguồn repo (4 repo public) và quyền gắn nhãn (research); ngưỡng và quy tắc chấm một lần giữ nguyên, và được khóa sha256 trước khi xem dữ liệu. Kết quả chấm một lần ngày 24/11/2026 là **FAIL**: đồng thuận giữa hai người gắn nhãn 0,747 (< 0,80), ECE 0,155 (> 0,10), khoảng 90% đúng ở 3/4 repo, và không tốt hơn hằng số. Theo giao thức, nhóm không chấm lại và không đổi ngưỡng.
>
> **2. Đề xuất.** Hạ FR-07 (risk_score chính thức) từ Must xuống *Won't (this release)*, với lý do pilot A1 FAIL. Cơ chế kiểm định vẫn giữ trong code để kết quả tái lập được; `risk_score` không còn hiển thị cho người dùng.
>
> **3. Thay thế trên giao diện.** Để trả lời câu hỏi "file nào cần chú ý" mà không dùng một xác suất chưa được chứng minh, GIRA hiển thị điểm **Code Health 1–10 theo quy tắc công khai** (độ phức tạp, độ dài hàm, độ sâu lồng, số tham số, kích thước file) và đánh dấu **hotspot** (file trong top 20% churn có điểm dưới 8), bên cạnh thứ tự churn đã được đánh giá trên holdout. Giao diện ghi rõ đây là quy tắc, không phải dự đoán lỗi.
>
> Về ngưỡng Code Health: độ phức tạp hàm tính theo McCabe (số điểm quyết định + 1), bắt đầu trừ điểm ở mức 10 như McCabe (1976) đề xuất. Các ngưỡng khác (độ dài hàm, độ sâu lồng, số tham số, kích thước file) theo quy ước bảo trì phổ biến. Tất cả được ghi phiên bản `code-health-rules-v1` và nêu rõ là chưa hiệu chỉnh bằng dữ liệu lỗi.
>
> Nhóm xin ý kiến của thầy/cô về việc hạ FR-07. Nếu thầy/cô muốn điều chỉnh ngưỡng Code Health, nhóm sẽ cập nhật thành phiên bản mới.
>
> Trân trọng,
> Nguyễn Trần Khánh Phụng, thay mặt nhóm C1SE.74

---

## 7. Tài liệu tham khảo dùng trong các phần trên
1. N. Nagappan and T. Ball, "Use of relative code churn measures to predict system defect density," in *Proc. ICSE*, 2005, pp. 284–292. doi:10.1145/1062455.1062514.
2. J. Śliwerski, T. Zimmermann, and A. Zeller, "When do changes induce fixes?," in *Proc. MSR*, 2005, pp. 1–5. doi:10.1145/1082983.1083147.
3. T. J. McCabe, "A complexity measure," *IEEE Transactions on Software Engineering*, vol. SE-2, no. 4, pp. 308–320, 1976. doi:10.1109/TSE.1976.233837.

Số trang và DOI cần đối chiếu với IEEE Xplore hoặc ACM trước khi nộp.
