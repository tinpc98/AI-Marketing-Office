# Meta/Facebook — chuẩn bị tích hợp

**Trạng thái: BLOCKED.** Ứng dụng chưa có OAuth, Token Vault, Graph client hay publishing service hoạt động. Không có Page nào được xác minh kết nối và không có bài Facebook nào được đăng bởi ứng dụng.

## Yêu cầu API đã kiểm tra

Tài liệu Meta được kiểm tra ngày 22-12-2026, 22:43 Asia/Ho_Chi_Minh (+07:00):

- Graph API hiện được tài liệu Meta hiển thị là `v27.0`: [Graph API docs](https://developers.facebook.com/docs/graph-api/).
- Ghi bài Page qua `POST /v27.0/{page-id}/feed` cần Page access token và task `CREATE_CONTENT`; tài liệu liệt kê `pages_manage_posts`, `pages_read_engagement`, `pages_show_list`: [Page Feed reference](https://developers.facebook.com/docs/graph-api/reference/page/feed/).
- Lịch version và thời hạn cần kiểm tra lại trước mỗi đợt triển khai: [Platform versioning](https://developers.facebook.com/docs/graph-api/guides/versioning/) và [version changelog](https://developers.facebook.com/docs/graph-api/changelog/versions).

## Việc cần chủ dự án thực hiện

1. Tạo Meta App trong tài khoản chủ dự án và chọn use case phù hợp cho quản lý Page.
2. Xác minh Business/Page access, role và task `CREATE_CONTENT` cho người cấp quyền.
3. Kiểm tra permission/review requirements của Meta với App Mode, Page count và loại dữ liệu cần lấy. Không giả định quyền đã được duyệt.
4. Cấp quyền qua OAuth consent chính thức; không gửi access token, app secret hoặc cookie trong chat, ticket hay repo.
5. Trước khi đưa token vào ứng dụng, phải bổ sung vault mã hóa, rotate/revoke flow, state/CSRF, quyền localhost và kiểm thử lỗi/token expiry.
6. Chạy Mock Graph Client trước. Live post chỉ sau khi người dùng xác nhận riêng cho từng bài/page; không dùng test bằng bài thật mặc định.

Chưa có redirect URI hay cấu hình App ID trong repo, vì OAuth flow chưa được triển khai. Không nhập credentials vào Settings hiện tại.
