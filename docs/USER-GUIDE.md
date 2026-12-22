# Hướng dẫn sử dụng nội bộ

## Khởi động

Chạy `node scripts/start-v2.mjs`, sau đó mở `http://127.0.0.1:5173`. Không mở cổng router hay reverse proxy ra Internet.

## Fanpage và danh mục

- Tạo/import page từ dữ liệu đã kiểm tra; topic code phải thuộc `knowledge/topics.json`.
- Vào Settings để thêm/sửa/ngừng dùng category chi tiết như tin bóng đá, khảo sát hoặc kiến thức hữu ích. Category không thay topic.
- Không xóa category đã được task/post sử dụng; chuyển sang inactive để ngăn chọn cho task mới mà vẫn giữ lịch sử.

## Tạo task và review

1. Chọn page, topic, nhóm nội dung tùy chọn, số lượng, thời gian và format.
2. Tạo task chỉ tạo prompt và job pending. Muốn chạy provider cần xác nhận job.
3. Sau khi nhập kết quả, mở Kho bài viết. Kiểm tra nguồn, thông tin thời sự, checklist, quyền sử dụng media và caption.
4. Sửa caption/asset sẽ làm mất hiệu lực approval cũ. Bài mới bắt đầu ở draft; quyết định duyệt cuối thuộc về người dùng.
5. Lịch nội bộ chỉ lưu thời gian dự kiến. Chưa có chức năng đăng bài Facebook thật hoặc tự chạy scheduler.

## Backup

Sao lưu `data/v2-db.json`, `knowledge/fanpages/`, `knowledge/topics.json`, `knowledge/content-categories.json` và `output/`. Không commit backup vận hành hoặc thông tin riêng tư.
