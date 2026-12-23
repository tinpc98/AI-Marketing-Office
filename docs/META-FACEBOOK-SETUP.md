# Kết nối Meta / Facebook

## Trạng thái

Adapter Graph API, OAuth server-side, mã hóa token, liên kết Meta Page, Insights, Publishing Service và worker lịch đã được cài trong source và kiểm thử bằng HTTP mock. **Chưa kết nối tài khoản Meta thật, chưa kiểm thử quyền trên Page thật và chưa đăng bài Facebook.** `PUBLISHING_ENABLED` và `SCHEDULER_ENABLED` mặc định `false`.

Tài liệu chính thức được kiểm tra ngày 23-12-2026 (+07:00): Meta đang hiển thị Graph API `v27.0`. Flow hiện dùng Authorization Code phía server và `state` ngẫu nhiên một lần chống CSRF. PKCE chưa được triển khai; xác minh lại yêu cầu của Meta App trước khi bật OAuth production. Redirect URI phải khớp tuyệt đối và dùng HTTPS. [Meta manual login flow](https://developers.facebook.com/documentation/facebook-login/guides/advanced/manual-flow), [Graph API versioning](https://developers.facebook.com/docs/graph-api/guides/versioning/).

## Endpoint và quyền

- OAuth: `https://www.facebook.com/v27.0/dialog/oauth`, sau đó server đổi code qua `https://graph.facebook.com/v27.0/oauth/access_token`.
- Page discovery: `GET /me/accounts?fields=id,name,category,access_token,tasks,link,picture`; Page token chỉ được giải mã trong bộ nhớ Backend.
- Đăng bài: `POST /{page-id}/feed` cho văn bản/liên kết; `POST /{page-id}/photos` cho một ảnh; upload unpublished photos rồi truyền `attached_media[index]` cho album nhiều ảnh. Meta yêu cầu Page token, task `CREATE_CONTENT`, cùng các quyền `pages_manage_posts`, `pages_read_engagement` và `pages_show_list`; ảnh tối đa 10 MB. [Page Feed](https://developers.facebook.com/docs/graph-api/reference/page/feed/), [Page Photos](https://developers.facebook.com/docs/graph-api/reference/page/photos/).
- Adapter có method đăng nhiều ảnh và được mock test; Kho Content hiện gắn một media cho mỗi bài nên chưa có luồng multi-photo end-to-end trong UI.
- Đọc bài hiện hành có thể cần `pages_read_user_content`; lấy Insights dùng `read_insights` và allowlist metrics đang có trong code. Quyền nâng cao / App Review có thể cần thiết tùy ứng dụng và Page. [Permissions](https://developers.facebook.com/documentation/development/permissions), [Page Insights](https://developers.facebook.com/docs/graph-api/reference/insights/).
- Nếu Graph trả code `190`, status phân biệt token hết hạn (`463`), authorization bị thu hồi (`458`) và cần xác thực lại (`459`, `460`, `464`, `467`). Meta có thể chỉ báo token hết hiệu lực khi API request tiếp theo được gọi. [Access token debugging](https://developers.facebook.com/docs/facebook-login/guides/access-tokens/debugging/), [Graph API error handling](https://developers.facebook.com/docs/graph-api/guides/error-handling/).

## Cấu hình bản cài Ubuntu 3.0.2

1. Người quản trị tạo hoặc chọn ứng dụng trong [Meta for Developers](https://developers.facebook.com/apps/). Bật Facebook Login và trường hợp sử dụng phù hợp cho Pages. Lấy App ID và App Secret từ phần cài đặt cơ bản. Không đưa App Secret vào trình duyệt, mã React hoặc nội dung giao cho AI.
2. Trong phần cài đặt Facebook Login, thêm địa chỉ HTTPS do bạn kiểm soát vào **Valid OAuth Redirect URIs**. Ví dụ minh họa là `https://marketing.example.org/api/meta/oauth/callback`. Cần dùng tên miền thật với HTTPS hoạt động và khớp cả đường dẫn, dấu gạch cuối. [Luồng đăng nhập của Meta](https://developers.facebook.com/documentation/facebook-login/guides/advanced/manual-flow).
3. Quản trị viên chỉ chuyển tiếp GET tại đúng đường dẫn `/api/meta/oauth/callback` tới `http://127.0.0.1:39831/api/meta/oauth/callback` trên máy chạy ứng dụng, giữ nguyên chuỗi truy vấn, đặt Host phía backend là `127.0.0.1:39831`. Không công khai giao diện, đường dẫn khác hoặc cổng dịch vụ. Tắt ghi truy vấn OAuth vào log proxy. Bản cài không tự cấp HTTPS. Cần hoàn tất đăng nhập trong cùng trình duyệt và trên máy mở ứng dụng để quay lại phiên cục bộ.
4. Mở `~/.local/share/ai-marketing-office/settings.env` bằng tài khoản chạy ứng dụng. Điền ba dòng đã có, giữ các mục khác. Không sao chép giá trị minh họa bên dưới.

```dotenv
META_APP_ID=<ID của ứng dụng Meta>
META_APP_SECRET=<bí mật của ứng dụng Meta>
META_REDIRECT_URI=https://marketing.example.org/api/meta/oauth/callback
```

5. Giữ quyền riêng tư của `settings.env` và `meta.key` (0600). Bản desktop tự tạo khóa khi mở lần đầu. Không thay khóa cũ. Vào **Quản lý dịch vụ → Khởi động lại dịch vụ**.
6. Mở **Quản lý Fanpage → Kết nối Facebook**. Luồng nhập yêu cầu `pages_show_list` và `pages_read_engagement`. Bấm **Tiếp tục với Facebook**, cấp quyền chỉ cho trang cần dùng. Nếu chưa thấy trang, kiểm tra quyền quản lý của tài khoản, lựa chọn trang, vai trò thử nghiệm, mức truy cập và yêu cầu App Review trong bảng điều khiển Meta. Xem [Pages API](https://developers.facebook.com/documentation/pages-api/getting-started) và [quyền của Meta](https://developers.facebook.com/documentation/development/permissions).
7. Chọn trang rồi **Xác nhận nhập**. Backend đối chiếu lại danh sách trước khi liên kết. Tên và ảnh cần được kiểm tra trước khi dùng trong nội dung. Trạng thái thiếu quyền đăng, đọc nội dung người dùng hoặc Insights trong Cài đặt vẫn có thể xuất hiện sau khi nhập vì luồng nhập chỉ yêu cầu hai quyền đọc. Luồng đầy đủ tại **Cài đặt** dành cho người dùng chủ động cấp thêm quyền. Không bật xuất bản chỉ để nhập trang.

## Cấu hình bản chạy từ mã nguồn

1. Chủ dự án tạo Meta App, bật use case Facebook Login / Page management phù hợp và khai báo chính xác HTTPS redirect URI.
2. Sao chép `.env.example` thành `.env` (Windows local) hoặc tạo environment file có quyền hạn chế trên Ubuntu. Không commit `.env`.
3. Tạo khóa riêng 32 byte. Ví dụ Ubuntu: `openssl rand -base64 32`. Có thể dùng Node trên Windows: `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`.
4. Điền `META_APP_ID`, `META_APP_SECRET`, `META_GRAPH_API_VERSION`, `META_REDIRECT_URI` và `META_TOKEN_ENCRYPTION_KEY`. Giá trị redirect trong file phải đúng URL đã đăng ký ở Meta.
5. Giữ `PUBLISHING_ENABLED=false` và `SCHEDULER_ENABLED=false` trong khi xác minh OAuth, Page, quyền và dữ liệu.
6. Vào Cài đặt → Kết nối Meta → OAuth. Kiểm tra token/quyền, chọn hồ sơ Fanpage local cho từng Meta Page, rồi đọc thông tin Page để đối chiếu. Đồng bộ chỉ trả dữ liệu xem; không ghi đè hồ sơ thương hiệu.

Không tạo tunnel, public server hoặc redirect HTTP chỉ để vượt điều kiện Meta. Cài đặt local mặc định không thể dùng callback Meta trực tiếp nếu chưa có HTTPS host được quản trị; cấu hình một reverse proxy HTTPS được kiểm soát khi chủ dự án phê duyệt giai đoạn triển khai.

## Bảo vệ token

- `TokenVault` mã hóa AES-256-GCM; key nằm ngoài file token và không được backup cùng dữ liệu.
- Token đã mã hóa nằm trong `data/meta-connections.json`, tách khỏi `data/v2-db.json`; Frontend chỉ nhận trạng thái và metadata Page. Meta tokens không nằm trong CSV/JSON fanpage, prompt hoặc workspace Codex.
- Request gửi token theo `access_token` param/body theo mẫu Graph API, nhưng app không log URL/body, không trả token trong lỗi và không đưa request sang workspace AI.
- `disconnect` xóa bản mã hóa local và yêu cầu Meta revoke quyền. Khi restore backup cần giữ key mã hóa riêng tương ứng; mất key thì ciphertext không giải mã được.
- Chưa có lớp đăng nhập người dùng cho website. Chỉ giữ local hoặc phía sau access control đã duyệt; Nginx HTTPS/Host allowlist không thay thế authentication.

## Trạng thái khi kết nối thật

`GET /api/meta/status` báo `not_configured`, `not_connected`, `connected`, `missing_permissions`, `token_expired`, `token_revoked`, `reauth_required`, `token_invalid` hoặc `connection_error`. `connected` chỉ xuất hiện sau khi OAuth callback đã đổi code và xác minh `/me` thành công.

Publishing chỉ chạy khi bật rõ biến môi trường, Page liên kết có task phù hợp, bài đã được người dùng duyệt, hash caption/media khớp và checklist đạt. `unknown_outcome` cần đối soát, không retry. Worker chỉ tự retry tối đa một lần với lỗi rate limit đã được xác định; bài quá hạn khi restart chuyển sang xử lý thủ công. Mỗi thao tác đăng ngay từ website cần xác nhận riêng.
