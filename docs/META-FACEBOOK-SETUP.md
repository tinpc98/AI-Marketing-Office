# Thiết lập Meta / Facebook

Ngày cập nhật: 23-12-2026 (Asia/Ho_Chi_Minh, +07:00).

## Trạng thái đã kiểm chứng

FIX 01 bổ sung schema nhiều tài khoản, nhiều Page, trung tâm Facebook, đồng bộ theo tài khoản, composer thủ công, trạng thái riêng từng Page và publisher hỗ trợ bài nhiều ảnh. Automated tests dùng dependency injection và mock HTTP; **chưa có tài khoản/Page Meta thật, chưa OAuth thật và chưa đăng Facebook thật**.

Trên runner Windows dùng cho lượt sửa này, `@primno/dpapi` nạp được nhưng phép `CryptProtectData` với scope `CurrentUser` trả lỗi Windows 2. Vì vậy App Secret và Page token không thể được lưu qua UI trên runner đó; cấu hình báo không sẵn sàng và dừng an toàn. Ứng dụng chỉ dùng DPAPI CurrentUser, không tự hạ xuống LocalMachine. Hãy kiểm tra lại bằng tài khoản Windows tương tác thông thường trước khi cấu hình credential thật.

## Cấu hình Meta App

1. Chủ dự án tạo một Meta App cho sản phẩm, bật use case Facebook Login/Page management phù hợp và thêm các tài khoản kiểm thử vào App Roles khi App còn ở Development mode.
2. Khai báo HTTPS Redirect URI chính xác trong Meta App. Redirect URI phải khớp toàn bộ scheme, hostname, path và dấu `/`. Chưa có callback HTTPS đã được Meta xác nhận và nối về ứng dụng local này.
3. Mở **Trung tâm Facebook → Thiết lập Meta**, nhập App ID, App Secret và Redirect URI. App Secret được gửi tới Backend và chỉ lưu trong file DPAPI CurrentUser thuộc profile Windows; Backend không trả Secret về Frontend. Không đặt Secret trong source, localStorage, prompt AI hoặc Git.
4. Khi DPAPI CurrentUser không sẵn sàng, không nhập App Secret hoặc token để tiếp tục. Khắc phục profile Windows/DPAPI rồi khởi động lại dịch vụ. Không đổi sang LocalMachine.
5. Facebook Login mở qua trình duyệt hệ thống. Cho tới khi có callback HTTPS hợp lệ nối về Backend và App được cấu hình tương ứng, nút OAuth chưa thể nghiệm thu live. Không tạo tunnel hoặc public backend để né yêu cầu này.

Graph API mặc định trong mã hiện tại là `v27.0`. Quyền đồng bộ và đăng bài tối thiểu đang dùng: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`. Page cần Page task `CREATE_CONTENT` hoặc quyền quản trị tương ứng. Quyền ở Development mode chỉ dùng được với tài khoản có App Role; người dùng ngoài role cần access phù hợp và App Review. Xác minh chính sách hiện hành trong [Graph API](https://developers.facebook.com/docs/graph-api/), [Page Feed](https://developers.facebook.com/docs/graph-api/reference/page/feed/) và [App Review](https://developers.facebook.com/docs/resp-plat-initiatives/app-review/introduction/).

## Kiểm thử Page token do Meta cấp

Chế độ này chỉ dùng để kiểm tra tích hợp với Page do người dùng quản lý. Có thể dán Page Access Token do công cụ chính thức của Meta cấp vào **Trung tâm Facebook → Tài khoản Facebook**; Backend kiểm tra thông tin Page/task rồi mã hóa token bằng DPAPI CurrentUser. Không dùng mật khẩu, cookie hoặc token phiên đăng nhập. Không coi test mode là OAuth/App Review hoàn tất.

Trên runner hiện tại thao tác lưu bị chặn bởi lỗi DPAPI nêu trên. Không có Page token thật nào được nhập hoặc sử dụng trong lượt kiểm thử.

## Quản lý nhiều kết nối

- Schema v2 lưu danh sách Facebook account; Account ID nội bộ dựa trên Meta user ID.
- Mỗi Page ID chỉ có một bản ghi Page. `account_links` giữ token/task/trạng thái riêng của từng tài khoản có quyền trên Page.
- Đồng bộ lại một account chỉ cập nhật grant của account đó; ngắt một account không xóa account khác hoặc hồ sơ Fanpage nội bộ. Liên kết hồ sơ nội bộ không bị ghi đè khi đồng bộ.
- Page thiếu task đăng hoặc bị tạm dừng sẽ không được chọn token xuất bản. Mất quyền ở một account không làm mất token hợp lệ của account khác.

## Soạn bài và lịch

Trong **Trung tâm Facebook → Tạo bài viết**, chọn một hoặc nhiều hồ sơ Fanpage đã liên kết, nhập caption chung hoặc caption riêng từng Page, thêm link và chọn tối đa 10 ảnh từ Kho Media. Có thể tải ảnh từ máy vào Kho Media; ảnh mới nhận `needs_check` cho đến khi quyền sử dụng được xác minh. Mỗi Page nhận publication record và kết quả độc lập. Lưu nháp không gửi bài. Đăng ngay/lên lịch yêu cầu xác nhận rõ ràng; live publishing và scheduler vẫn tắt mặc định.

Thời gian lịch dùng `Asia/Ho_Chi_Minh` (+07:00). Lỗi Page này không hủy kết quả Page khác. POST có kết quả không xác định không được tự retry; cần đối soát trên Meta.

## Bảo vệ credential và dữ liệu

- Windows dùng DPAPI `CurrentUser` cho App Secret và token mới. File token nằm trong `data/meta-connections.json`; App Secret nằm riêng trong profile app. Secret/token không xuất hiện trong DTO frontend, log hoặc prompt AI.
- Bản mã token AES-256-GCM schema cũ vẫn được đọc để migration; không xóa `meta.key` legacy cho tới khi xác nhận không còn token cũ cần giải mã.
- Sao lưu profile dữ liệu trước khi nâng cấp. DPAPI CurrentUser chỉ giải mã được dưới cùng Windows user/profile; khi khôi phục, giữ bản sao lưu mã hóa và dùng đúng tài khoản Windows.
- Trên Linux, DPAPI không khả dụng. Không copy `node_modules` Windows sang Ubuntu; chưa nghiệm thu quản lý credential Meta trên Ubuntu.

## Kết quả còn thiếu

Chưa có bằng chứng về OAuth thật, Page thật, quyền Meta thật, Post ID, permalink hoặc lịch đã đăng. Để mở live cần App/role/permissions, callback HTTPS được Meta chấp nhận và nối về Backend, DPAPI CurrentUser hoạt động, sau đó người dùng xác nhận riêng trước bài test thật. Không bật `PUBLISHING_ENABLED` hoặc `SCHEDULER_ENABLED` trong lượt triển khai này.
