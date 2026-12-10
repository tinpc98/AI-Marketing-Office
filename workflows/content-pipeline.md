# Quy trình sản xuất nội dung V1
1. Manager đọc yêu cầu, chọn hồ sơ page, xác định số lượng, mục tiêu, định dạng và thời gian. Nếu thiếu dữ liệu thiết yếu, ghi rõ; vẫn làm phần không phụ thuộc dữ liệu đó. Tạo thư mục run mới trong output, lưu brief.md.
2. Research phân loại claim cần xác minh. Ghi nguồn có ID duy nhất và URL vào research.md. Không có nguồn phù hợp thì block claim/bài đó.
3. Strategy lập calendar.md, ID bài duy nhất theo run; dùng giờ +07:00.
4. Content Writer xuất posts.json theo mẫu. Designer bổ sung visual; Video Creator bổ sung script nếu cần. Không bắt buộc mỗi bài phải có ảnh. Các bài blocked vẫn có record nhưng không viết claim chưa xác minh như sự thật.
5. Reviewer kiểm tra từng bài và ghi lý do. Sửa tối đa một vòng, kiểm lại. Chỉ dùng draft, blocked, ready_for_review.
6. Manager chạy validator nếu có Node.js, lưu report.md: số bản nháp, blocked, ready_for_review, kết quả validator và danh sách asset còn thiếu. Trả đường dẫn các file. Không thực hiện hành động Facebook.

Mỗi run tự chứa dữ liệu của nó. Không ghi đè run cũ. Với nhiều fanpage, giữ riêng hồ sơ, ID bài, nguồn và giọng văn. Các URL nguồn trong post phải khớp research.md. `proposed_at` không phải lịch đăng thực. Nếu yêu cầu chỉ có một caption, rút gọn kế hoạch nhưng vẫn giữ các bước xác minh, review và trạng thái.
