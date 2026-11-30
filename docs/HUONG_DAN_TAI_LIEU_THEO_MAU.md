# Hướng dẫn làm bộ tài liệu Capstone theo mẫu (đối chiếu source GIRA)

> Lập ngày 29/11/2026. Mẫu: `D:\CAPSTONE\Capstone_Doctument` (bộ C1SE.83 EduQuiz, 13 loại tài liệu).
> Tài liệu GIRA hiện có: `D:\CAPSTONE\Tài Liệu`. Code đối chiếu: nhánh `integration/main-develop-code-warnings` (`2381c7c`, extension 0.3.0).
> Các nội dung cần sửa chi tiết cho Proposal, SRS, SDD, Test và User Manual đã có sẵn trong [CAP_NHAT_TAI_LIEU_2026-11-24.md](CAP_NHAT_TAI_LIEU_2026-11-24.md). File này không chép lại phần đó mà chỉ trỏ tới.

---

## 0. Quy ước chung cho mọi file (lấy theo mẫu)

Mọi file `.docx` trong mẫu đều mở đầu bằng 4 khối giống nhau. GIRA phải làm giống hệt để bộ hồ sơ đồng bộ:

| Khối | Mẫu EduQuiz | GIRA điền |
|---|---|---|
| Trang bìa | International School / Capstone Project / CMU-SE 450 – C1SE.83 / tên tài liệu / Version / Date / Submitted by / Approved by | CMU-SE 450 – **C1SE.74**; *GIRA: Git History-Based Defect …* (tên đúng như Proposal v1.2); Approved by: **MSc. Võ Văn Thuận** |
| PROJECT INFORMATION (bảng 14 dòng) | Project acronym, Title, Start/End date, Lead institution, Mentor, Scrum master, Team members | Lấy nguyên bảng 1 và 2 của Proposal v1.2. Start date **05/10/2026** (lịch 6 sprint Phụng chốt 31/10/2026) |
| Document info (bảng 6 dòng) | Document Title, Reporting period, Author(s), Role, Date, File name | Title đúng loại tài liệu; File name theo quy tắc bên dưới |
| REVISION HISTORY + DOCUMENT APPROVALS | Version, Date, Comments, Author, Approval; bảng chữ ký Mentor + từng thành viên | Ghi đủ các version đã có; cột Approval để **Pending** cho tới khi mentor ký thật |

**Quy tắc đặt tên file** (mẫu dùng `C1SE.83_<Loại>_EduQuiz_vX.Y`): đặt thống nhất `C1SE.74_<Loai>_GIRA_vX.Y.docx`, ví dụ `C1SE.74_ArchitectureDesign_GIRA_v1.0.docx`. Các file hiện tại đang lẫn kiểu (`1.GIRA_Proposal_v1.2`, `GIRA_TEST_PLAN`, `GIRA_UIDESIGN`, `C1_TestCase_Sprint1_V1.0_`) → nên đổi tên khi nộp. Mỗi file nộp kèm bản PDF giống mẫu.

**Ngôn ngữ:** mẫu viết tiếng Anh; Proposal GIRA cũng tiếng Anh → giữ tiếng Anh cho mọi tài liệu nộp.

**Nguyên tắc số liệu:** chỉ ghi số đã có trong `GIRA_WORKLOG.md`, kết quả test hoặc báo cáo ML. Không ghi “Done/Approved/PASS” cho việc chưa có bằng chứng (ví dụ nghiệm thu thủ công TC_ACC_01–16 **chưa chạy**). FR-07 từ nay là **Code Health và hotspot**; không tài liệu nào ghi risk_score nữa.

---

## 1. Bảng tổng: mẫu ↔ tài liệu GIRA ↔ việc cần làm

| # | Loại tài liệu (mẫu) | File GIRA hiện có | Tình trạng | Mức ưu tiên |
|---|---|---|---|---|
| 1 | Proposal | `1.GIRA_Proposal_v1.2.docx` | Có, cấu trúc khớp mẫu. Cần lên **v1.3** theo mục 1 của CAP_NHAT | Cao |
| 2 | Project Plan | `2.GIRA_Project_Plan_v1.1.docx` | Có, nhiều hơn mẫu. Cần lên v1.2: lịch 6 sprint, bảng Cost, ma trận rủi ro | Trung bình |
| 3 | User Stories | `4.USER_STORY_GIRA_v1.1.docx` | Có nhưng **khác cấu trúc mẫu** (gộp bảng, kèm Architecture và Product Backlog) | Cao |
| 4 | Product Backlog (docx + xlsx) | `GIRA_Product_Sprint_Backlog.xlsx` (có 2 bản: có và không có “(1)”) | Có xlsx; **chưa có docx** | Cao |
| 5 | Sprint Backlog (docx + xlsx) | nằm chung trong workbook trên | Có sheet Sprint 1–6; **chưa có docx**, cần burndown | Trung bình |
| 6 | Architecture Design | — | **Chưa có** | Cao |
| 7 | Database Design | `C1SE.74_GIRA_DatabaseDesign_v1.1.docx` | Có nhưng **lệch code nặng** (10 bảng đề xuất, code có 3 bảng) | Cao |
| 8 | Interface Design | `GIRA_UIDESIGN.docx` | Có; cần cập nhật theo UI 0.3.0 | Trung bình |
| 9 | Code Standard | — | **Chưa có** | Trung bình |
| 10 | Test Plan | `GIRA_TEST_PLAN.docx` | Có; thiếu mục Quality objective, Risk & Assumptions, Test management | Trung bình |
| 11 | Test Case (6 file xlsx, mỗi sprint 1 file) | `C1_TestCase_Sprint1..3_V1.0_.xlsx`, `C1SE.74_GIRA_TestCase_FINAL.docx` | Có 3/6 sprint, **Sprint 2–3 mô tả tính năng không có trong code** | **Rất cao** |
| 12 | Meeting Minutes | — | **Chưa có** | Trung bình (cần biên bản thật) |
| 13 | Reflection | — | **Chưa có** | Thấp (làm cuối) |

**Thứ tự làm đề xuất:** (11) sửa Test Case sai → (1) Proposal v1.3 → (3)(4) User Stories + Product Backlog → (6) Architecture → (7) Database → (8) Interface → (9) Code Standard → (10) Test Plan → (5) Sprint Backlog → (2) Project Plan → (12) Meeting Minutes → (13) Reflection.

Lý do: Test Case và Database đang ghi những thứ code không làm, nếu hội đồng mở demo sẽ lộ ngay. Product Backlog/User Stories là “gốc ID” (PB/US/FR) mà mọi tài liệu sau tham chiếu tới, nên phải chốt trước.

---

## 2. Hướng dẫn từng file

### 2.1 Proposal → `C1SE.74_Proposal_GIRA_v1.3.docx`

> **Đã làm ngày 29/11/2026:** `D:\CAPSTONE\Tài Liệu\C1SE.74_Proposal_GIRA_v1.3.docx` (kèm `.pdf`, 31 trang). Bản v1.2 giữ nguyên. Chưa có chữ ký mentor; việc đổi FR-07 ghi "pending mentor approval".

**Cấu trúc mẫu (15 mục):** Project Title · Team Members · Supervisor · Problem Statement · Survey/Existing Solutions · Objectives & Scope · Key Features & Requirements (FR, NFR) · Constraints & Assumptions · Target Users · Technology Stack · Methodology & Plan · System Architecture · Risks · Deliverables · References.

Proposal v1.2 đã có đủ các mục này (thêm 6.4–6.6 và 15 AI Usage Disclosure, giữ nguyên được). Việc cần làm:

1. **FR-07 đổi thành Code Health**, không nhắc risk_score nữa (quyết định ngày 29/11/2026). Dán các dòng ở mục 2.1a bên dưới. Các dòng này **thay** FR-07, FR-08, FR-11, FR-17, FR-19 và NFR-06 trong mục 1 của `CAP_NHAT_TAI_LIEU_2026-11-24.md`. Hai dòng FR-20 và NFR-08 trong CAP_NHAT vẫn dùng nguyên.
2. Xóa mọi câu nói về “official risk_score” trong phần giới thiệu, 6.4 và 12.4. Thay bằng đoạn ở mục 2.1b.
3. Mục 10 Technology Stack phải khớp code: Python 3.15 + FastAPI + Pydantic 2 + SQLite (`backend/storage.py`); TypeScript 5 strict + VS Code API ≥ 1.85 (`extension/`); React 18 + Vite 5 (`frontend/`); scikit-learn **chỉ dùng offline** để đánh giá (`backend/ml/evaluate_temporal.py`); GitHub Actions (`.github/workflows/ci.yml`).
4. Mục 5 Survey: mẫu dùng bảng so sánh **Characteristics × các sản phẩm**. Nên thêm một bảng kiểu đó: SonarQube, CodeScene, Radon/flake8, GIRA, với các hàng như “dùng lịch sử Git”, “chạy cục bộ”, “có xác suất đã kiểm định”, “trong VS Code”.
5. Revision history thêm dòng `1.3 | <ngày> | FR-07 redefined as rule-based Code Health and hotspots; CSV v4, 4 warning rules, CI; aligned with code 0.3.0 | GIRA Team | Pending`.
6. ⚠ Đổi nội dung một FR Must vẫn là thay đổi phạm vi, nên cần mentor duyệt. Cột Approval ghi “Pending mentor approval” cho tới khi mentor đồng ý.

#### 2.1a Các dòng FR/NFR mới (tiếng Anh, dán vào bảng 7.2/7.3)

| ID | Requirement | Status |
|---|---|---|
| **FR-07 (Must)** Code Health and hotspots | For every Python file of a completed scan the system shall compute a rule-based Code Health score from 1 to 10 (policy `code-health-rules-v1`) with a level (healthy ≥ 8, warning ≥ 4, alert < 4), list each penalty with its rule, value, threshold, function and line, and mark the file as a hotspot when it is in the official churn top 20% and its score is below 8 (policy `churn-top20-x-health-below-8-v1`). Files that cannot be read or parsed get no score and a reason. Hotspots are not marked when the history is incomplete. | Implemented. `backend/code_health.py`, `GET /api/v1/scans/{scan_id}/code-health`; dashboard Code health column, Order by Hotspots, penalty reasons in Inspect; tests `test_code_health.py`, `code-health.test.cjs`. The score is a rule, not a defect probability. |
| **FR-08 (Must)** Review priority | The system shall order files for review by churn and explain the order. | Implemented. Official order `within_repo_top20_log_churn_v3` (evaluated on holdout v6). Additional views: experimental rank_v6 ML ranking and review tiers (churn top 20% × ML top 20%). Neither is a probability. |
| **FR-11 (Must)** CSV export | The system shall export the report as CSV. | Implemented. `gira-report-csv-v4` (RFC 4180, UTF-8 BOM, formula-injection guard): file, function and warning rows with review rank, ML rank, review tier, code health, level, hotspot and the policy of each. |
| **FR-17 (Must)** Value labelling | Every value shown shall state what kind of value it is. | Implemented. Each value is labelled as measurement, rule, evaluated ranking, experimental ranking or validated-on-holdout probability. Code Health is labelled rule-based and not validated against defect data. |
| **FR-19** Bug-fix labels and probability | Users with push, maintain or admin rights shall label commits as bug-fix or not; with enough labels the system shall show a 90-day defect probability with a 90% interval. | Implemented. `backend/label_routes.py`, `bugfix_labels.py`; v5 probability validated on holdout v5 with automatic labels (ECE 0.018; the 90% interval contained the true rate in 13/13 repositories). With human labels on 4 public repositories (November 2026) it was poorly calibrated (ECE 0.155), so the dashboard shows it as a rough estimate. |
| **NFR-06** Truthfulness | Measurements, rules, rankings and probabilities shall never be presented as one another. | Met. The client rejects any Code Health payload that claims to be a probability. |

#### 2.1b Đoạn thay cho phần giới thiệu/kết quả

> To answer "which files deserve attention", GIRA combines the evaluated churn ranking with a rule-based Code Health score (1–10). The score is built from published, versioned rules: McCabe cyclomatic complexity [McCabe 1976], function length, nesting depth, parameter count, file size and the number of complex functions. A file is a hotspot when it changes often (churn top 20%) and its health is below 8. Code Health is a transparent rule, not a defect probability. Its thresholds are team conventions and have not been calibrated against defect data.

**risk_score bị loại khỏi phạm vi dự án** (quyết định ngày 29/11/2026; code đã gỡ cùng ngày). Không tài liệu nào nhắc tới risk_score.

**Riêng kết quả gắn nhãn thủ công tháng 11 (ECE 0,155) vẫn phải giữ**, vì nó là giới hạn của **xác suất v5 đang hiển thị** chứ không chỉ của risk_score. Thẻ xác suất trong dashboard (`frontend/src/ConnectedApp.tsx`) cũng đang ghi kết quả này. Bỏ đi thì người đọc sẽ tưởng xác suất v5 đáng tin hơn thực tế. Cách ghi: “human-label check on 4 public repositories (November 2026): ECE 0.155 → probability shown as a rough estimate”. Không cần dùng tên risk_score hay “pilot A1”.

### 2.2 Project Plan → `C1SE.74_ProjectPlan_GIRA_v1.2.docx`

**Cấu trúc mẫu:** 1 Introduction (Purpose, Overview, Deliverable) · 2 Team Organization (Scrum team info; Role & Responsibility; Communication methodology; Communication & report) · 3 Development Process (hình Scrum) · 4 Schedule & Cost (Project schedule 47 dòng task; Cost person/hours; Total cost) · 5 Project Risk (ma trận Likelihood × Severity + bảng risk).

Plan v1.1 của GIRA chi tiết hơn mẫu, giữ được. Bổ sung cho đủ mẫu:

- **2.1 Scrum Team Information**: bảng Full name | Phone | Email | Position (lấy từ bảng 2 Proposal). Ghi rõ ai là Product Owner, Scrum Master, Developer.
- **2.3–2.4 Communication**: bảng Audience | Topic | Frequency | Method (ví dụ: họp mentor hằng tuần, Daily qua Messenger/Zalo, GitHub PR review, Jira).
- **3 Development Process**: chèn hình Scrum và ghi Definition of Done đúng như Proposal v1.2 mục 11.
- **4.1 Project Schedule**: 6 sprint × 10 ngày: 05–14/10, 15–24/10, 25/10–03/11, 04–13/11, 14–23/11, 24/11–03/12; dự phòng 04–05/12. Mỗi sprint liệt kê task chính lấy từ sheet Sprint N Backlog.
- **4.2 Cost**: bảng Full name | Role | Salary rate (USD/hour) và Total cost (giờ × đơn giá + tool). GIRA dùng công cụ miễn phí (GitHub, VS Code), ghi 0 USD cho tool.
- **5 Project Risk**: thêm bảng “RATING FOR LIKELIHOOD AND SEVERITY” như mẫu, rồi bảng Risk | Definition | Level | Likelihood | Mitigation. Đưa các rủi ro thật đã xảy ra: thiếu repo có quyền push (→ amendment A1), pilot FAIL, CRLF Windows làm phồng churn, model nhiều feature không thắng churn.
- Thay mọi mốc ngày cũ (03/09/2026, D3/D4/D6) bằng lịch mới; dòng 4.1 hiện ghi “Implementation baseline on 05 November 2026” nên cập nhật về `2381c7c`.

### 2.3 User Stories → `C1SE.74_UserStories_GIRA_v1.2.docx`

**Cấu trúc mẫu:** 1 Introduction (Overview document; Project background: Business value, Solution) · 2 User Stories: **mỗi story một mục 2.x, mỗi mục một bảng 5 dòng** (As a / I want to / So that / Acceptance criteria / Priority–Estimate).

File GIRA v1.1 đang gộp nhiều story vào một bảng và có thêm mục System Architecture + Product Backlog. Sửa:

1. Bỏ mục 2 System Architecture (chuyển sang Architecture Design) và mục 3 Product Backlog (chuyển sang Product Backlog).
2. Thêm mục 1 Introduction như mẫu (lấy Problem Statement và Objectives của Proposal, viết ngắn).
3. Tách mỗi story thành một mục riêng. Danh sách story nên khớp với tính năng **đang có trong code**:

| US | Vai trò | Story | Nguồn code |
|---|---|---|---|
| US01 | Developer | Scan repo Git đang mở trong VS Code | `extension/src/extension.ts` lệnh `gira.scan`; `POST /api/v1/scans` |
| US02 | Developer | Scan repo public bằng URL GitHub | `backend/github_import.py` `POST /api/v1/github/repositories` |
| US03 | Developer | Xem tiến trình scan và hủy được | `frontend/src/components/ScanProgressView.tsx`; `GET /api/v1/scans/{id}` |
| US04 | Reviewer | Xem danh sách file nên review trước (churn top 20%) kèm lý do | `backend/review_priority.py`; `GET .../review-priority` |
| US05 | Reviewer | Xem xếp hạng ML thử nghiệm rank_v6 | `backend/ml_ranking.py`; `GET .../ml-ranking` |
| US06 | Reviewer | Xem Code Health 1–10 và hotspot (**FR-07**) | `backend/code_health.py`; `GET .../code-health` |
| US07 | Reviewer | Xem hàm nào trong file nên đọc trước | `backend/function_priority.py`; `GET .../functions` |
| US08 | Developer | Thấy decoration/hover/CodeLens trong editor | `extension/src/annotations.ts`, `editorAnnotations.ts`; lệnh `gira.toggleAnnotations` |
| US09 | Developer | Thấy code warnings trong Problems panel | `backend/code_findings.py`; `extension/src/codeWarnings.ts`; `gira.showCodeWarnings` |
| US10 | Reviewer | Export CSV | `extension/src/csv.ts` (`gira-report-csv-v4`); `gira.exportCsv` |
| US11 | Maintainer | Gắn nhãn bug-fix cho commit | `backend/label_routes.py`, `bugfix_labels.py` |
| US12 | Maintainer | Xem xác suất lỗi 90 ngày v5 có khoảng 90% | `GET .../defect-probability` |
| US13 | Developer | Đặt session token, kiểm tra kết nối backend | `gira.setSessionToken`; `DiagnosticsView.tsx`; `GET /api/v1/health` |
| US14 | Developer | Quét lại sau khi backend tắt rồi bật lại, scan cũ vẫn mở được | `backend/storage.py` (`recover_interrupted`, cache theo SHA) |

> Lưu ý: giao diện hiện **chỉ có tiếng Anh** (test `the UI is English-only: no language module or setting ships`). Đừng viết story hay mô tả tính năng EN/VI, dù `GIRA_TONG_QUAN_DU_AN.md` cũ còn ghi.

Acceptance criteria của từng story: lấy từ cột “Baseline and remaining acceptance” trong bảng FR của Proposal và từ test tương ứng trong `backend/tests/` hoặc `extension/test/` (ví dụ US06 ↔ `test_code_health.py`, `code-health.test.cjs`). Không viết story nào về risk_score.

### 2.4 Product Backlog → `C1SE.74_ProductBacklog_GIRA_v1.0.docx` + sheet `Product Backlog` trong xlsx

**Cấu trúc mẫu docx:** 1 Introduction (Purpose, Scope, References) · 2 Product Backlog Specification (bảng ID | Theme | As a | I want to | So that; bảng thang Priority/Estimate; bảng Product Backlog | Priority | Estimate) · 3 Challenges · 4 Stakeholders and User Description.

**Cấu trúc mẫu xlsx:** Id | Heading | As a.. | I want to .. | so that .. | Acceptance Criteria | Priority | Sprint No | Estimate | Remarks.

Làm:
1. Mỗi dòng PB ứng với một User Story ở 2.3 (PB1 ↔ US01…). Thêm cột Remarks ghi FR tương ứng (FR-01…FR-20) để truy vết.
2. Cột **Sprint No** phải đúng sprint thật đã làm (đối chiếu `GIRA_WORKLOG.md` và lịch sử merge), không phải sprint dự định ban đầu.
3. Priority: mẫu dùng thang 1–3; GIRA đang dùng MoSCoW trong Proposal → thêm bảng quy đổi (Must = 3, Should = 2, Could = 1, Won't = 0) ở mục 2.
4. Mục 3 Challenges: dữ liệu nhãn bug-fix ít, không có repo có quyền push, phải trung thực về độ tin cậy, Git edge cases (rename, CRLF, shallow clone).
5. Chỉ giữ **một** workbook: hai file `GIRA_Product_Sprint_Backlog.xlsx` và `... (1).xlsx` đang trùng. So sánh, giữ bản mới nhất (08/11) và xóa bản kia sau khi kiểm.

### 2.5 Sprint Backlog → `C1SE.74_SprintBacklog_GIRA.xlsx` + `.docx`

**Cấu trúc mẫu xlsx:** sheet `Main` (Sprint | Start | End | Status | Work committed | Work delivered) · sheet `Sprint N Backlog` (Sprint Id | Backlog Id | Description | Owner | Status | Estimate | Completed | Effort vs Estimate | các cột ngày) · sheet dữ liệu **burndown** (Actual vs Ideal). Bản docx chỉ là các bảng + biểu đồ burndown chụp từ xlsx.

Workbook GIRA đã có Main, Sprint 1–6 Backlog/Reports, Impediment, Retrospective → đủ khung. Cần:
- Mỗi Sprint Backlog có nhóm task **Document** ở đầu như mẫu (Planning meeting, Update Test Plan, Update Interface Design, Update Meeting Minutes, Create Test Case), sau đó nhóm Design, Code, Test.
- Cột Completed/Effort phải là giờ thật (lấy từ worklog Start/Stop). Không có số thật thì để trống, không bịa.
- Thêm biểu đồ burndown cho từng sprint.
- Sprint 6 (24/11–03/12) đang chạy: Status là In Progress.

### 2.6 Architecture Design → `C1SE.74_ArchitectureDesign_GIRA_v1.0.docx` (**mới**)

**Cấu trúc mẫu:**
1. Introduction (Purpose; Document reference)
2. Project reference (Project overview; Business driver: business problem, business need, project goals)
3. Architecture Drivers (High-level requirements; System context; Use case entities E01…; Operational use cases UC01…; Quality attributes QA01…)
4. Constraints (Business; Technical)
5. High-level Architecture (Module view; Component & Connector view; Allocation view), mỗi view có hình + bảng Role | Responsibility

Nội dung GIRA lấy từ code:

**3.3.1 Use case entities (mỗi entity một bảng ID | Name | Description | …):**
E01 Developer/Reviewer · E02 Repository maintainer (người gắn nhãn, có quyền push/maintain/admin) · E03 ML maintainer (offline) · E04 Git repository (local) · E05 GitHub API (kiểm quyền, clone repo public) · E06 GIRA backend · E07 VS Code.

**3.3.2 Operational use cases:** dùng lại US01–US14 ở 2.3, mỗi UC một bảng 8 dòng như mẫu (ID, Name, Actor, Description, Pre-condition, Post-condition, Main flow, Alternative/Exception). Exception lấy từ mã lỗi API trong `backend/fixtures/api-v1/error-*.json` và CAP_NHAT 2.3 (`SCAN_NOT_FOUND`, `RESULT_NOT_READY`, `RESCAN_REQUIRED`…).

**3.4 Quality attributes:**

| ID | Thuộc tính | Bằng chứng trong code |
|---|---|---|
| QA01 | Security | Backend chỉ nghe `127.0.0.1`, Bearer token, token lưu trong VS Code SecretStorage; không chạy code của repo (chỉ đọc blob bằng `git cat-file --batch`) |
| QA02 | Truthfulness (NFR-06) | Mỗi giá trị gắn nhãn measurement/rule/evaluated/experimental/probability; `fetchCodeHealth` từ chối payload tự nhận là xác suất |
| QA03 | Reproducibility | Model đóng băng bằng SHA-256 (`ml_ranking.py` `MODEL_SHA256`), cache theo full SHA, JSON schema có version (`backend/schemas/`) |
| QA04 | Performance | Đọc blob batch: 55 file 3,7 s → 0,25 s; scan chạy nền, có cache |
| QA05 | Maintainability | Hợp đồng API tách riêng (`api_contracts.py`, `sprint2_contracts.py`), CI chạy pytest + tsc + extension test + build VSIX |

**4 Constraints:** chỉ Python repo; cần lịch sử Git đầy đủ (shallow clone bị đánh dấu thiếu); chạy cục bộ, không có server; không hiển thị xác suất nào chưa được kiểm định (Code Health là quy tắc); nhóm 3–4 người, 6 sprint.

**5.1 Module view:**

| Module | Thư mục/file | Trách nhiệm |
|---|---|---|
| VS Code extension | `extension/src/extension.ts`, `sidebar.ts`, `status.ts` | Đăng ký lệnh, sidebar, status bar |
| API client | `extension/src/client.ts` | Gọi backend, kiểm hợp đồng chặt |
| Editor integration | `annotations.ts`, `editorAnnotations.ts`, `codeWarnings.ts`, `fileContext.ts` | Decoration, hover, CodeLens, Problems panel, so khớp blob id |
| Report/CSV | `report.ts`, `dashboard.ts`, `csv.ts`, `labels.ts` | Webview dashboard, xuất CSV v4, gắn nhãn |
| Dashboard webview | `frontend/src/components/*View.tsx`, `services/api.ts` | 6 màn hình (xem 2.8) |
| API layer | `backend/api.py`, `sprint2_api.py`, `scoring_routes.py`, `label_routes.py`, `github_import.py` | REST `/api/v1`, `/api/v2` |
| Extraction | `extraction.py`, `scan_history.py`, `read_numstat.py`, `static_python.py`, `sprint2.py` | Đọc Git first-parent, tính feature, độ phức tạp McCabe |
| Scoring | `review_priority.py`, `function_priority.py`, `code_health.py`, `code_findings.py`, `ml_ranking.py`, `scoring.py` | Xếp hạng churn, Code Health (FR-07), warnings, rank_v6, xác suất v5 |
| Persistence | `storage.py` | SQLite: scans, bugfix_labels, bugfix_label_events |
| Offline ML | `backend/ml/*.py`, `tools/verify_ml_ranking_v6.py` | Train/đánh giá offline, không chạy trong sản phẩm |

**5.2 C&C view:** vẽ VS Code ↔ (webview postMessage) ↔ extension ↔ HTTP JSON + Bearer trên 127.0.0.1 ↔ FastAPI ↔ git CLI (subprocess) / SQLite / GitHub REST API. Lấy hình 12.1–12.2 trong Proposal làm gốc.

**5.3 Allocation view:** máy dev Windows/macOS/Linux chạy VS Code + VSIX (`tools/build_connected_vsix.py`) và backend Python cục bộ hoặc container (`Dockerfile`); GitHub Actions cho CI.

### 2.7 Database Design → `C1SE.74_DatabaseDesign_GIRA_v1.2.docx` (**sửa lớn**)

**Cấu trúc mẫu:** 1 Introduction (Purpose, Objectives, Audience, Scope, System overview, Acronyms) · 2 Assumptions, constraints, dependencies · 3 System overview (DBMS configuration) · 4 Architecture (Hardware/software; Datastores) · 5 Database-wide design decisions · 6 Administrative functions (Responsibility; Applications using DB; **Physical design: mỗi bảng một mục + bảng cột**; Table relationship diagram) · 7 References.

**Lệch với code hiện tại:** file v1.1 mô tả 10 bảng (`repositories`, `scans`, `scan_reports`, `file_features`, `functions`, `dataset_versions`, `file_labels`, `model_artifacts`, `model_evaluations`, `file_predictions`). Trong `backend/storage.py` (migration `PRAGMA user_version=2`) chỉ có **3 bảng**:

| Bảng | Cột (đúng thứ tự trong code) | Khóa / ràng buộc |
|---|---|---|
| `scans` | scan_id, repository_id, full_commit_hash, feature_schema_version, configuration_hash, cache_key, request_json, configuration_json, status_json, result_json, created_at | PK scan_id; index `scans_cache(repository_id, cache_key)` |
| `bugfix_labels` | repository_id, commit_sha, label, labeler_login, permission, github_repository, updated_at | PK (repository_id, commit_sha); CHECK label ∈ {bugfix, not_bugfix} |
| `bugfix_label_events` | id, repository_id, commit_sha, label, labeler_login, permission, github_repository, created_at | PK id AUTOINCREMENT; nhật ký thay đổi nhãn (label NULL = xóa nhãn) |

Cách sửa:
1. Mục 6.3 Physical design: viết đúng 3 bảng trên, mỗi bảng một bảng 4 cột như mẫu (Column | Type | Constraint | Description). Type lấy đúng `TEXT`/`INTEGER`.
2. Mục 5 Design decisions: giải thích vì sao feature của file, hàm và manifest được lưu **trong `result_json`** dạng JSON có schema version (`backend/schemas/ExtractionResult-v3`, `Sprint2Report-v3`, `ResultManifest-v4`) thay vì tách bảng: scan đã hoàn tất thì bất biến, đọc theo cả scan, schema có version giúp tái lập.
3. Bảng “Proposed entity” cũ: chuyển xuống phụ lục **“Logical entities inside result_json”** (file features, functions…), hoặc ghi rõ “Proposed, not implemented”. Model artifact nằm ở file (`backend/ml/rank_v6.json`, `v5_params.json`) có SHA-256 chứ không ở DB.
4. Mục 6.4 ERD: vẽ 3 bảng; quan hệ logic `bugfix_labels.repository_id` ↔ `scans.repository_id` (không có FOREIGN KEY trong code, phải ghi rõ).
5. Mục 6.1 Responsibility: ai quản lý migration; 6.2 Application using DB: chỉ backend GIRA.
6. Thêm mục recovery: scan đang `accepted/running` khi backend tắt sẽ được đánh dấu lại lúc khởi động (`recover_interrupted`).

### 2.8 Interface Design → `C1SE.74_InterfaceDesign_GIRA_v1.1.docx`

**Cấu trúc mẫu:** 1 Overview (Purpose) · 2 Interface & specification: mỗi màn hình một mục, gồm **ảnh chụp + bảng “Display | tên màn hình”** liệt kê từng control (No, Name, Type, Description/Action).

File GIRA đã có đúng 7 màn hình khớp tên component thật (`sidebar.ts`, `ExtensionIntroView`, `SetupScanView`, `ScanProgressView`, `AnalysisReportView`, `CodeInspectionView`, `DiagnosticsView`). Cần cập nhật:
1. Chụp lại ảnh từ bản **0.3.0** (mục III.3 đang ghi `gira-0.2.0.vsix`).
2. AnalysisReportView: thêm cột Code health, chế độ *Order by: Churn (official) / ML ranking / Hotspots*, badge Review tiers và badge “Code health (rule-based): N hotspots”.
3. CodeInspectionView: thêm lý do trừ điểm Code Health.
4. Thêm mục mới cho **giao diện trong editor**: decoration/hover/CodeLens và Problems panel (code warnings 4 quy tắc). Mẫu chỉ có web nhưng GIRA là extension, nên những màn hình này là bắt buộc.
5. Mỗi control ghi điều kiện hiển thị, ví dụ “ẩn khi file trên đĩa khác blob đã quét”.
6. ⚠ Màn hình Intro (`ExtensionIntroView.tsx` dòng 207) đang ghi “halstead volume”, nhưng code **không tính Halstead**. Đừng chép câu này vào tài liệu; nên sửa luôn câu chữ trong code.

### 2.9 Code Standard → `C1SE.74_CodeStandard_GIRA_v1.0.docx` (**mới**)

**Cấu trúc mẫu:** 1 Introduction · 2 Code conventions theo từng ngôn ngữ: 2.1 back-end (Naming, Architecture/DI, Async, REST API design, Error handling, Formatting); 2.2 front-end (Component, JSX, State, Event, Styling, Routing, Accessibility).

Với GIRA, chia thành 3 phần, mỗi quy ước kèm **ví dụ thật từ repo**:

- **2.1 Python backend:** snake_case cho hàm/biến/module; UPPER_CASE cho hằng (`MODEL_SHA256`); hàm thuần, chỉ dùng thư viện chuẩn khi có thể (`code_health.py`); Pydantic model cho request/response (`api_contracts.py`); REST theo dạng `/api/v1/scans/{scan_id}/<resource>`, lỗi trả về `ApiErrorResponse` có `code` dạng UPPER_SNAKE (`SCAN_NOT_FOUND`, `MODEL_CHANGED`); không chạy code của repo người dùng; mọi file đóng băng có SHA-256; mỗi module có test `backend/tests/test_<module>.py`.
- **2.2 TypeScript extension:** `strict: true` (`extension/tsconfig.json`); camelCase; lệnh có tiền tố `gira.`; chuỗi UI để trong `package.nls.json` (EN/VI); kiểm payload trước khi hiển thị (`client.ts`); test `extension/test/*.test.cjs` chạy bằng `node --test`.
- **2.3 React dashboard:** function component + hooks; mỗi màn hình một file `XxxView.tsx` trong `components/`; gọi API qua `services/api.ts`; `strict: true`; build riêng cho webview (`vite.extension.config.ts`).
- **2.4 Git & review:** nhánh `feature/*`, `fix/*`, `integration/*`; commit theo Conventional Commits (`feat:`, `fix:`, `docs:`, `ci:`, như lịch sử git); PR phải qua CI (pytest, tsc, extension test, build VSIX).
- ⚠ File `.editorconfig` ở gốc repo hiện chứa nội dung README chứ không phải cấu hình editor. Nên thay bằng cấu hình thật (indent 4 cho Python, 2 cho TS, LF, UTF-8) rồi mới ghi vào Code Standard.

### 2.10 Test Plan → `C1SE.74_TestPlan_GIRA_v1.1.docx`

**Cấu trúc mẫu:** 1 Quality objective · 2 Scope of test (Functions; User interface) · 3 Test strategy · 4 Entry/Exit criteria · 5 Test management (Team; Communication tools; Test management tools) · 6 Risk & Assumptions (bảng risk + ma trận Probability/Severity; bảng assumptions) · 7 Test schedule · 8 Reference.

File GIRA đang theo khung IEEE (I–VII) và có lịch test 52 dòng. Bổ sung cho đủ mẫu:
1. **Quality objective**: ví dụ “toàn bộ test tự động pass trên CI; 0 lỗi mức Critical mở; mọi FR Must có ít nhất 1 test case PASS”.
2. **Test strategy**: 3 tầng thật: unit/integration pytest (**263 passed, 2 skipped** ở `9fa7c98` theo CAP_NHAT 4.1; chạy lại trên commit nộp để lấy số mới), extension `npm test` (99/99), nghiệm thu thủ công TC_ACC_01–16 (`docs/MANUAL_ACCEPTANCE_GUIDE_VI.md`, **chưa chạy**). Thêm đánh giá ML theo protocol đăng ký trước (holdout v5/v6/v7), lấy từ bảng 4.2 CAP_NHAT. Dòng pilot A1 viết lại thành “human-label check of the v5 probability: ECE 0.155”, không nhắc risk_score.
3. **Test management tools**: pytest, node --test, GitHub Actions, Excel test case, Jira.
4. **Risk**: thiếu máy macOS/Linux để chạy test symlink; nghiệm thu thủ công tốn công; dữ liệu nhãn hạn chế.
5. Features *not* to be tested: Halstead và treemap (không có trong sản phẩm). FR-07 Code Health nằm trong phạm vi test (TC_ACC_16, `test_code_health.py`).

### 2.11 Test Case → `C1SE.74_TestCase_Sprint1..6_GIRA_v2.0.xlsx` (**đã làm ngày 29/11/2026**)

> Sáu file đã nằm trong `D:\CAPSTONE\Tài Liệu\`. Tổng cộng 162 case, trong đó 144 case tự động đã chạy trên commit `789530a`: 142 PASS, 2 SKIPPED (test symlink chỉ chạy trên Linux). Còn 18 case thủ công (TC_ACC và CI) để trống, chờ người chạy. File cũ (`C1_TestCase_Sprint1..3_V1.0_.xlsx`, `C1SE.74_GIRA_TestCase_FINAL.docx`) đã chuyển vào Thùng rác ngày 29/11/2026.

**Cấu trúc mẫu (mỗi sprint 1 file):**
- Sheet `Test report`: Project name, Stage (Sprint N), Test environment, Tester, bảng tổng PASS/FAIL theo module.
- Mỗi module 1 sheet: Module, Code (viết tắt, ví dụ SI), Tester, dòng Status (TOTAL | PASS | FAIL | Not Implemented | SKIPPED), dòng Re-test status, rồi bảng: **STT | Test case ID | Requirements ID | Description | Pre-condition | Step | Data | Expected result | Test date | Actual result | Re-test date | Re-test result | Assign to**.

**Lệch nghiêm trọng với code:**

| Sheet/module trong file GIRA | Thực tế trong code | Cách sửa |
|---|---|---|
| Sprint 2 – *2. Halstead Complexity*; FINAL – FE09-B | Không có Halstead ở backend (chỉ có McCabe trong `static_python.py`) | Xóa module, hoặc đánh **Not Implemented** kèm lý do |
| Sprint 3 – *1. Random Forest Classifier*; FINAL – FE12-ML | RF chỉ dùng **offline** để so sánh trong `backend/ml/evaluate_temporal.py` và không thắng churn. Sản phẩm dùng rank_v6 (pairwise logistic regression, 3 feature) | Đổi thành “ML ranking rank_v6 (experimental)”, test theo `test_ml_ranking.py` |
| Sprint 3 – *2. Risk Probability Scoring*, *4. Risk Classification*; FINAL – FE12-PR, FE04-RC | Không có trong sản phẩm | Đổi thành “FR-07 Code Health level healthy/warning/alert” và “Defect probability v5 (labelled)” |
| Sprint 3 – *3. Hotspot Treemap View*; FINAL – FE06-TM | Không có treemap; hotspot là cột + chế độ Order by Hotspots | Gộp vào module “FR-07 Code Health & hotspots”, dựa trên TC_ACC_16 và `test_code_health.py` |

**Làm tiếp Sprint 4–6** (hiện chưa có file), gợi ý module theo code:
- Sprint 4: Review priority & explanations · Bug-fix labeling (`test_bugfix_labels.py`) · GitHub URL scan (`test_github_import.py`) · Function pages.
- Sprint 5: Defect probability v5 · ML ranking rank_v6 · CSV v4 (`csv.test.cjs`) · Editor annotations.
- Sprint 6: Code Health & hotspots · Code warnings 4 quy tắc (`test_code_findings.py`, `code-warnings.test.cjs`) · Review tiers · CI/VSIX packaging.

Quy tắc điền:
- **Requirements ID** ghi FR-xx/PBxx để truy vết.
- **Actual result/Test date** chỉ điền khi đã chạy thật. Test tự động: ghi lệnh + commit + kết quả. Test thủ công: chưa chạy thì để trống và Status = Not run.
- Dùng một bộ ID xuyên suốt: `TC_<MODULECODE>_<NN>`, ví dụ `TC_CH_01` cho Code Health.
- Sau khi sửa xlsx, cập nhật `C1SE.74_GIRA_TestCase_FINAL.docx` (bảng tổng 20 module) cho khớp; nếu mẫu không có bản docx thì có thể bỏ file này.

### 2.12 Meeting Minutes → `C1SE.74_MeetingMinute_GIRA_v1.0.docx` (**mới**)

**Cấu trúc mẫu:** sau phần bìa là danh sách bảng (Table 1…N). Mỗi buổi họp là **một bảng “Meeting Information” 12 dòng**: tên buổi họp, ngày giờ, địa điểm/online, chủ trì, thư ký, người tham dự, vắng, mục tiêu, nội dung thảo luận, quyết định, action items (người, hạn), buổi họp tiếp theo. Thứ tự: giới thiệu đề tài → Proposal review → Plan overview → Interface overview → mỗi sprint 3 buổi (**Planning, Review, Retrospective**).

Với 6 sprint GIRA, dự kiến khoảng 4 + 18 = 22 bảng. Nguồn để điền: `GIRA_WORKLOG.md` (Start/Stop theo CK), sheet Retrospective/Impediment trong workbook, lịch sử PR trên GitHub, tin nhắn nhóm. Các quyết định quan trọng có ngày thật nên ghi đúng: chốt bài toán 11/11/2026; chính sách dữ liệu (`GIRA_DATA_POLICY_DECISION_2026-11-11.md`); chọn lịch 6 sprint ngày 31/10/2026; amendment A1; kết quả pilot FAIL. **Chỉ ghi buổi họp đã thật sự diễn ra**; buổi nào không có biên bản thì ghi nhóm tự tổng hợp lại, không ghi là có chữ ký mentor.

### 2.13 Reflection → `C1SE.74_Reflection_GIRA_v1.0.docx` (**mới, làm cuối**)

**Cấu trúc mẫu:** sau bìa, **mỗi thành viên một bảng 4 dòng**: Your name | What went well | What could be improved / challenges | What I learned (và action cho dự án sau).

Mỗi người tự viết phần của mình. Gợi ý chất liệu thật: phát hiện lỗi CRLF qua tái lập; chấp nhận kết quả model không thắng churn; quy trình đăng ký protocol trước khi chấm holdout; pilot FAIL và cách xử lý trung thực. Ghi chép trong `D:\CAPSTONE\GIRA_LEARNING_NOTES.md` dùng làm nguồn được.

---

## 3. Checklist trước khi nộp

- [ ] 13 loại tài liệu có đủ, đặt tên `C1SE.74_<Loai>_GIRA_vX.Y`, mỗi file kèm PDF.
- [ ] Bìa, Project Information, Revision History, Approvals giống nhau ở mọi file.
- [ ] ID thống nhất: FR (Proposal) ↔ US (User Stories) ↔ PB (Product Backlog) ↔ UC (Architecture) ↔ TC (Test Case).
- [ ] Không còn Halstead, Random Forest (như tính năng sản phẩm), treemap hay risk_score ở bất kỳ tài liệu nào (tìm bằng Ctrl+F “risk”). Kết quả ECE 0,155 của xác suất v5 với nhãn thủ công vẫn phải có trong FR-19 và Test Report.
- [ ] FR-07 ở mọi tài liệu đều là Code Health & hotspots: Proposal, User Stories US06, Product Backlog, Architecture UC, Test Case.
- [ ] Database Design khớp `backend/storage.py` (3 bảng, user_version 2).
- [ ] Số test lấy từ lần chạy trên đúng commit nộp; nghiệm thu thủ công ghi đúng trạng thái.
- [ ] Việc đổi nội dung FR-07 ghi “Pending mentor approval” cho tới khi mentor đồng ý.
- [ ] Xóa file tạm `~$GIRA_Proposal_v1.2.docx` và workbook trùng.
