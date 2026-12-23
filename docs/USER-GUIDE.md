# Hướng dẫn sử dụng nội bộ

## Khởi động

Chạy `node scripts/start-v2.mjs`, sau đó mở `http://127.0.0.1:5173`. Không mở cổng router hay reverse proxy ra Internet.

## Fanpage và danh mục

- Tạo/import page từ dữ liệu đã kiểm tra; topic code phải thuộc `knowledge/topics.json`.
- Vào Settings để thêm/sửa/ngừng dùng category chi tiết như tin bóng đá, khảo sát hoặc kiến thức hữu ích. Category không thay topic.
- Không xóa category đã được task/post sử dụng; chuyển sang inactive để ngăn chọn cho task mới mà vẫn giữ lịch sử.

## Tạo task và review

1. Chọn page, topic, nhóm nội dung tùy chọn, số lượng, thời gian và format.
2. Chọn Codex CLI (ChatGPT) nếu health cho biết đã đăng nhập ChatGPT. Tạo task chỉ tạo prompt và job chờ; người dùng bấm xác nhận để chạy provider.
3. Khi job hoàn tất, Backend yêu cầu `posts.json`, `activity.jsonl` hợp lệ và `review.md` trước khi đồng bộ vào Kho Content. Bài mới vẫn `draft`/`ready_for_review`, không tự phê duyệt.
4. Trong Kho Content, kiểm tra caption, nguồn, checklist và quyền media. Sửa caption/poster sẽ hủy approval hash cũ.
5. Bài đủ điều kiện có thể được người dùng phê duyệt trong V2. Lịch đơn hoặc hàng loạt chỉ chấp nhận bài `approved`, hash còn khớp và checklist đạt.

## Meta và xuất bản

- Vào Cài đặt → Kết nối Meta để kiểm tra cấu hình, bắt đầu OAuth, xác minh token/quyền, liên kết Meta Page với hồ sơ local, đối chiếu thông tin Page hoặc ngắt kết nối.
- `PUBLISHING_ENABLED=false` và `SCHEDULER_ENABLED=false` mặc định. Chưa bật live publish cho tới khi chủ dự án cấu hình App/permissions và chọn rõ chế độ vận hành.
- Khi Publishing được bật, Kho Content hiện nút “Đăng ngay” cho bài đã duyệt. Hộp xác nhận gửi đúng một yêu cầu. Sau đăng, xem trạng thái, Facebook Post ID/lỗi và mở permalink nếu Meta trả về.
- Lịch chạy theo Asia/Ho_Chi_Minh (+07:00). Scheduler chỉ xét bài đến hạn mới sau khi backend khởi động; bài đã quá hạn khi restart cần được đổi lịch hoặc đăng bù có xác nhận. Timeout POST đưa bài về `unknown_outcome`; đối soát trên Meta trước khi thao tác lại.
- Scheduler chỉ tự retry tối đa một lần khi Meta xác định rate limit an toàn. Lỗi khác cần xử lý thủ công. Preflight service vẫn là dry-run riêng.

## Tạo poster

- Mở Kho Media và dùng Poster Template Studio để chọn một trong 10 bố cục cùng kích thước vuông, dọc, story hoặc ngang.
- Chọn hồ sơ local và topic để lấy màu đã xác minh, hotline đã xác minh, footer đúng scope. Logo không được chèn nếu chưa có file và quyền được xác nhận.
- Tạo preview; tải SVG hoặc PNG, hoặc lưu PNG trực tiếp vào Kho Media. Khi chọn bài trong form, PNG được gắn vào bài và hash duyệt cũ sẽ mất hiệu lực nếu bài đã duyệt.
- Asset mới mặc định `needs_check`. Mở thông tin asset để xác minh quyền sử dụng trước khi duyệt lại. PNG cần Chromium/Chrome headless và font Noto Sans/Unicode trên Backend; chưa xác nhận render thật trên Ubuntu trong môi trường này.

## Lịch và Dashboard

- Lịch lọc được Fanpage, trạng thái duyệt V2 và trạng thái xuất bản; xem hôm nay/ngày mai, bài quá hạn và xung đột cùng Fanpage.
- Có thể kéo thả hoặc đổi giờ từng bài. “Lên lịch hàng loạt” xếp các bài đã chọn cách nhau tối thiểu 60 phút; Backend kiểm tra lại approval, hash và nội dung nguyên tử trước khi lưu.
- Dashboard tách số bài chờ duyệt/đã duyệt khỏi đã lên lịch, đã đăng, thất bại, quá hạn và chưa rõ kết quả.

## Backup

Sao lưu `data/v2-db.json`, `knowledge/fanpages/`, `knowledge/topics.json`, `knowledge/content-categories.json` và `output/`. Không commit backup vận hành hoặc thông tin riêng tư.
