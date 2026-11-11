---
name: gira-dataset-review
description: Kiểm tra và chuẩn bị dataset GIRA trước khi train; đối chiếu Git features với extractor, kiểm bằng chứng nhãn và xử lý dữ liệu thiếu. Dùng khi rà soát, chỉnh hoặc xuất dữ liệu huấn luyện GIRA, hoặc kiểm chứng thay đổi extractor ảnh hưởng train/inference.
---

# Kiểm chứng dữ liệu GIRA

Làm việc bằng tiếng Việt. Thực hiện yêu cầu trên dữ liệu và code thực; phân biệt kết quả đã kiểm chứng, nhãn sơ bộ và thông tin còn thiếu.

## Xác định nguồn và checkout

- Xác định repo root, file/sheet đầu vào và phạm vi người dùng yêu cầu. GIRA có thể có nhiều checkout; đối chiếu đường dẫn hiện tại trước khi dùng code hoặc chạy lệnh. Không lấy code của checkout khác mà không nêu rõ nguồn.
- Khi cần hiểu luồng xuất features, đọc phần liên quan trong [hướng dẫn Sprint 2](../../../docs/SPRINT2_NHAT_GUIDE_VI.md). Đường dẫn máy và kết quả test trong tài liệu có thể là lịch sử; xác nhận lại theo môi trường hiện tại.
- Khi kiểm định nghĩa features, đọc [policies](../../../docs/SPRINT2_POLICIES.md), [extractor](../../../backend/extraction.py), [contract](../../../backend/sprint2_contracts.py) và [phân tích Python](../../../backend/static_python.py) ở mức cần thiết. Nếu tài liệu và code khác nhau, ghi rõ khác biệt; không tự coi một bản đã được nhóm nghiệm thu.

## Rà soát dataset

1. Liệt kê sheet, số dòng, repo, snapshot, phân bố nhãn, trạng thái review và train_eligible. Xác minh bảng đang xem có chứa các mẫu mới được nhắc tới hay chỉ là bản cũ.
2. Kiểm khóa mẫu repo + full snapshot SHA + file path, dòng trùng, kiểu dữ liệu, số không hữu hạn, ô thiếu và missing flags.
3. Đối chiếu công thức với extractor đang dùng. Các công thức thường gặp:
   - churn = added_lines + deleted_lines.
   - Với feature schema `file-python-s2-v3`, `relative_churn = added_lines / executable_loc` khi `executable_loc > 0`. Đây là M1 thích ứng ở mức file: phía dòng thêm của Git bao gồm dòng mới của phần thay thế; dòng xóa không cộng vào tử số. Nếu mẫu số bằng 0 hoặc không đếm được, giá trị là null với missing reason. Schema v2 cũ dùng công thức khác; không trộn hai phiên bản khi train.
   - change_frequency = touching_commits / max(file_age_days, 1).
4. Kiểm phạm vi lịch sử, first-parent/merge, rename, cách đếm contributor, timestamp, LOC và complexity. Không tự coi LOC là số dòng không trống; đọc định nghĩa trong code.
5. Kiểm ngày kết thúc theo dõi bằng snapshot + horizon_days. Cửa sổ quan sát nhãn tương lai tách biệt với cửa sổ lịch sử để tính features. Features không được lấy thông tin sau snapshot.
6. Phân biệt ô trống hợp lệ với dữ liệu chưa thu thập. Ví dụ không có hàm có thể dẫn đến max_complexity=null với NO_FUNCTIONS; không tự thay mọi null bằng 0.

## Kiểm chứng nhãn

Với chính sách nhóm đã chốt về lỗi tồn tại tại snapshot và được xác nhận/sửa trong cửa sổ theo dõi:

- POSITIVE cần issue/PR/fix liên quan tới file và bằng chứng lỗi đã tồn tại tại snapshot. Fix trong cửa sổ theo dõi chưa đủ nếu lỗi mới xuất hiện sau snapshot.
- OBSERVED_NEGATIVE cần đủ thời gian theo dõi và rà nguồn theo chính sách đã ghi. Không quan sát thấy fix không chứng minh file sạch lỗi.
- UNKNOWN giữ ngoài tập train có giám sát; giữ evidence và lý do chưa kết luận.
- Ghi full fix SHA, thời gian, bug_case_id và phạm vi tái hiện khi có căn cứ. Test logic tách riêng hoặc dùng mock không tương đương chạy toàn bộ package/model; báo cáo đúng phạm vi.
- Không tự điền tên người review, ngày duyệt hoặc quyết định thay thành viên. Giữ train_eligible=0 khi các điều kiện cần còn thiếu. Review chỉ là một điều kiện, không tự bảo đảm đủ dữ liệu để đánh giá model.

## Đồng bộ features và chỉnh file

- Cùng tên schema hoặc cùng configuration_hash chưa chứng minh số liệu tương thích. Kiểm thêm phiên bản extractor, cấu hình thực, runtime khi liên quan và tái lập một baseline từ full SHA.
- Khi đồng bộ, dùng một bộ trích xuất đã xác định cho các mẫu liên quan; giữ nhãn/evidence tách khỏi features. Không chỉ sửa chuỗi schema để che khác biệt công thức.
- Liệt kê chênh lệch theo file, snapshot, feature, giá trị nguồn và giá trị tính lại. Không khẳng định nguyên nhân chênh lệch từ một giả thuyết chưa kiểm chứng.
- Nếu không tái tạo được bảng nguồn, giữ bản nguồn và tạo bản tính lại được ghi nhãn rõ. Không tuyên bố đã khớp số liệu cũ. Đưa kết quả đối chiếu cho người dùng xem.
- Ưu tiên đọc các object/file liên quan và dùng cache. Khi tối ưu cách đọc Git, kiểm đối chiếu với extractor gốc; tránh tải lặp toàn repo để kiểm vài file. Giữ output và SQLite ngoài repo đang được quét.
- Khi chỉnh Excel, dùng nền trắng, chữ dễ đọc; giữ dữ liệu nguồn và lưu bản sao. Chỉ sửa phạm vi được yêu cầu hoặc phần phụ thuộc cần thiết. Nếu có công cụ/skill spreadsheet trong môi trường, dùng theo hướng dẫn của công cụ đó.

## Kiểm trước train và báo cáo

- Phân biệt dataset pilot chạy thử pipeline với dữ liệu đủ để đánh giá chất lượng. Không có một ngưỡng số mẫu tùy ý bảo đảm model tốt.
- Kiểm số mẫu dương độc lập và nhãn ở từng tập; một mẫu dương không đủ để chia train/validation/test có ý nghĩa. Không nhân bản mẫu để tạo cảm giác đủ dữ liệu.
- Ghi cách chọn snapshot. Mẫu tìm từ known fix là tập bổ sung có thiên lệch chọn mẫu; tập đánh giá cần cohort có phạm vi rõ và không chỉ lấy file đã biết lỗi.
- Kiểm chia tập theo thời gian, cửa sổ nhãn và bug_case_id để tránh rò rỉ. Fit preprocessing chỉ trên train. Không tự train hoặc chỉnh chính sách nhãn khi người dùng chỉ yêu cầu kiểm dữ liệu.
- Nếu sửa extractor, dùng test liên quan trong repo; chỉ chạy test extension khi thay đổi ảnh hưởng extension/client hoặc cần tích hợp. Không dùng kết quả test lịch sử làm kết quả lần hiện tại.
- Kết quả cuối nêu: số mẫu thêm/sửa thực tế, phân bố nhãn, trường thiếu, chênh lệch, các kiểm tra đã chạy, giới hạn và việc cần làm tiếp. Khi chỉ thêm cột hướng dẫn, nói rõ đã thêm 0 mẫu. Dẫn file/sheet hoặc code làm bằng chứng.

## Ví dụ gọi

`$gira-dataset-review Kiểm file Excel được gửi, báo cáo trường thiếu và khả năng dùng để train; chưa sửa file.`

`$gira-dataset-review Đối chiếu 7 mẫu mới với extractor và dữ liệu nguồn, lưu bản Excel nền trắng cùng bảng chênh lệch.`
