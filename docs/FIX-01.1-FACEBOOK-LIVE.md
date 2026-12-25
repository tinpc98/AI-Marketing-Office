# FIX 01.1 — Facebook Live Readiness

Ngày: 24/12/2026 (Asia/Ho_Chi_Minh)

## Trạng thái

- Source đã có thay đổi cần thiết cho 3.1.1. EXE local đã build (23,680,761 bytes; SHA-256 `205278ee155791cb6b80f4b8cbdcc4f4115819bc023f0a2d95543b66d57d19f9`). Bản cài hiện chạy trên máy là 3.1.1 sau khi người dùng xác nhận nâng cấp.
- Đã cài đè 3.0.3 → 3.1.1 sau khi người dùng xác nhận. Backup trước nâng cấp đã được xác minh: `backup-20261224T012909Z-be0722` (9 mục được manifest xác minh).
- Chưa triển khai endpoint ra Internet, chưa kết nối Facebook thật và chưa đăng bài.
- Nghiệm thu live: **BLOCKED do chưa có Meta App/callback được xác minh**.

## Những gì đã sửa

- `FanpagesPage` dùng `FacebookConnectionWizard` mới cho nút **Kết nối Facebook**. Modal Ubuntu và `settings.env` cũ đã bị xóa khỏi `FanpageActions`.
- Wizard có sáu bước tiếng Việt: tạo Meta App; kiểm tra cấu hình/vault; kết nối tài khoản; chọn Page; xem quyền đăng; hoàn tất.
- App ID, App Secret và callback HTTPS được nhập trong giao diện. Backend không trả Secret về Frontend; UI chỉ gửi credential khi DPAPI CurrentUser khả dụng.
- Callback OAuth quay về Fanpage Manager sẽ tự xác minh lại kết nối và quyền. Nút đăng nhập đổi thành **Thêm tài khoản Facebook** khi đã có account; repository giữ các account riêng và hợp nhất grant theo Page ID.
- OAuth yêu cầu `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`; wizard hiển thị quyền còn thiếu và task đăng trên từng Page, không đánh dấu thành công nếu thiếu.
- Windows mở OAuth URL đã kiểm tra host/path bằng browser hệ thống.
- Callback HTTPS bị chặn nếu là localhost/địa chỉ IP hoặc sai đường dẫn; UI yêu cầu /api/meta/oauth/callback chính xác. Build payload được bổ sung `desktop/windows-external.mjs` để không thiếu helper khi cài.
- Page token từ Graph API Explorer là đường kiểm thử riêng: token chỉ được xác minh với Graph API rồi mã hóa bằng DPAPI; không thay thế Facebook Login account.

## DPAPI và credential cũ

### Nguyên nhân Windows 2

Runner chạy dưới `desktop-fcj6gbj\codexsandboxoffline`, khác SID với tài khoản cài ứng dụng `desktop-fcj6gbj\Admin`; `USERPROFILE` runner trỏ tới thư mục Admin nhưng profile không được nạp cho runner. Native `ProtectedData` và `@primno/dpapi` trong runner đều trả lỗi 2. Theo [Microsoft CryptProtectData](https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata), DPAPI scope CurrentUser phụ thuộc ngữ cảnh người dùng Windows hiện tại. Điều này phân biệt được lỗi runner với profile của ứng dụng đã cài.

### Kết quả

- Dưới đúng tài khoản `Admin`, profile Windows được nạp. Thử nghiệm dữ liệu giả qua .NET `ProtectedData` và helper native Node cài trong ứng dụng đạt protect/unprotect.
- Một tiến trình Node mới dưới cùng Admin giải mã dữ liệu giả do tiến trình trước bảo vệ được: **PASS kiểm tra qua tiến trình mới**. Không có Secret/token thật trong test hoặc log.
- Windows TokenVault mới ghi bằng DPAPI CurrentUser và dừng ghi khi DPAPI lỗi; không fallback plaintext hoặc AES cho lần ghi mới. Đọc envelope AES-GCM cũ vẫn được giữ để migration tương thích.
- App Secret cũ trong `settings.env` chỉ được chuyển vào file DPAPI rồi mới xóa khỏi env. Nếu protect thất bại, startup/migration dừng; không có nhánh plaintext fallback.
- Profile hiện tại không có Meta App Secret/token Facebook cần migrate. Vì vậy không có credential thật để xác nhận migration đầu cuối.
- Sau khi cài 3.1.1, đã lưu credential giả qua API, restart Backend, và xác nhận App Secret được đọc lại bằng DPAPI CurrentUser dưới cùng Admin. Credential giả đã xóa sau test. Chưa reboot toàn bộ Windows; đây là service restart test, không phải reboot test.
- Bản 3.0.3 trước nâng cấp chưa chứa tích hợp DPAPI mới. Service 3.1.1 sau cài đã vượt qua test lưu/đọc credential giả qua restart.

## Đánh giá đăng nhập Meta

| Phương án | Hành vi theo tài liệu hiện hành | Đánh giá cho bản Windows này |
|---|---|---|
| Desktop Login | Meta cảnh báo desktop app cần webview nhúng. Tài liệu nêu `https://www.facebook.com/connect/login_success.html`, `response_type=token` cho desktop và app phải bắt fragment, rồi xác minh token phía server. Windows 8 broker có thể dùng package SID. | Chưa tích hợp webview/broker. Không tuyên bố browser ngoài hiện tại tương đương Desktop Login được Meta chấp thuận. |
| Authorization Code + HTTPS callback | `response_type=code` phù hợp khi server xử lý token; App Secret ở server, callback phải khớp URI dùng lúc bắt đầu. | Đây là đường đang triển khai: browser hệ thống mở dialog, server đổi code, state chống CSRF, DPAPI giữ Secret/token. Cần URI HTTPS công khai đã được khai báo chính xác. Meta chưa xác minh cấu hình App thực tế nên live vẫn BLOCKED. |
| Graph API Explorer | Có thể tạo/chọn Page token cho app mà người dùng giữ vai trò admin/developer/tester và các quyền được cấp. | Dùng cho test Page token/Graph API, không coi là kết nối OAuth account hoặc nghiệm thu live đầy đủ. |

Không suy diễn rằng Meta chấp nhận callback localhost. Không lấy cookie/token phiên browser, không gọi API nội bộ, không bỏ qua OTP/CAPTCHA/xác minh thiết bị. Tham khảo [Meta Manual Login Flow](https://developers.facebook.com/documentation/facebook-login/guides/advanced/manual-flow) và [Graph API Explorer](https://developers.facebook.com/docs/graph-api/guides/explorer/).

## HTTPS cần gì và chi phí

Nếu tiếp tục OAuth Code qua callback server, cần hostname thuộc quyền kiểm soát, DNS, chứng chỉ TLS hợp lệ và route callback công khai khớp tuyệt đối với Valid OAuth Redirect URI trong Meta App. Origin Backend tiếp tục bind `127.0.0.1:39831`; reverse proxy/tunnel chỉ được chuyển tiếp endpoint OAuth callback và phải dùng host/origin allowlist. Không cấu hình, mua domain, cài tunnel, mở firewall hoặc deploy trong lần này.

Cloudflare Tunnel tạo kết nối đi ra từ máy cục bộ; tài liệu Cloudflare nói không cần gói Access trả phí để publish route, nhưng hostname public vẫn có thể truy cập từ Internet. Domain mua qua Cloudflare Registrar tính theo giá registry, thay đổi theo TLD. Do chưa biết domain/tài khoản/provider hiện có, ước tính an toàn hiện tại là **$0 phí tunnel/Access bổ sung nếu đã có hostname và tài khoản phù hợp; phí domain/DNS hoặc VPS chưa xác định**. Tunnel không đồng nghĩa backend được giữ kín: route callback vẫn public. [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/), [public application routes](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/routing-to-tunnel/), [Registrar pricing model](https://developers.cloudflare.com/registrar/).

Nếu không muốn đưa callback ra Internet, cần xem xét một phương án Desktop Login/webview đúng hướng dẫn Meta. Phương án đó cần quyết định kỹ thuật và xác minh với Meta App thực tế trước; chưa được thực hiện.

## Kiểm thử và nghiệm thu

### PASS kiểm thử tự động

- `npm test`: PASS 71/71 — V1 14/14, Backend 45/45, deployment/desktop 12/12.
- `npm run lint`: PASS.
- TypeScript `tsc --noEmit`: PASS qua `npm run build`.
- Vite production build: PASS. Cảnh báo bundle lớn nhất vẫn khoảng 516.48 kB minified / 166.80 kB gzip.
- Regression test kiểm tra OAuth opener chỉ chấp nhận URL Facebook đã kiểm tra và release payload có chứa helper Windows.

### PASS kiểm thử Windows thật

- Chrome 159 headless/CDP chạy dưới `desktop-fcj6gbj\Admin` với user-data-dir tạm. PASS render trên preview loopback và PASS UI đã cài 3.1.1 qua API thật: tiêu đề wizard, hướng dẫn tạo Meta App, DPAPI sẵn sàng, không có hướng dẫn Ubuntu/settings.env.
- Preview ban đầu không nối backend. Kiểm tra sau cài chạy trên ứng dụng 3.1.1 thật và xác nhận `not_configured`, không có account/Page Facebook.
- `npm run test:desktop`: PASS trên bản cài 3.1.1; shortcut Desktop/Start Menu trỏ đúng launcher, Backend 3.1.1 hoạt động, Codex CLI 0.172.0 sẵn sàng, startup giữ trạng thái off. Backend/Scheduler và publishing đều off.

### Kết nối Facebook thật — CHƯA PASS

- Chưa có. Không có Meta App ID/Secret, callback HTTPS đã đăng ký, developer role được xác minh hoặc Page thật.

### Đăng bài thật — CHƯA PASS

- Chưa có. Không tạo/schedule/publish bài Facebook trong lần này.

### BLOCKED do Meta

- Tài khoản Meta Developer/App và quyền trên Meta App thực tế chưa được chủ dự án cung cấp/xác minh.
- Cần hoàn thành Facebook Login product/use case, Valid OAuth Redirect URI, quyền cần thiết và App Review/Advanced Access nếu tài khoản dùng không phải App role.
- Sau khi có cấu hình hợp lệ, người dùng nhập trực tiếp trong UI. Không dán App Secret hoặc access token vào chat/log.
- Chỉ đăng đúng một bài sau khi có quyền thật và người dùng xác nhận chính xác nội dung, ảnh, Page đích. Chỉ tạo lịch sau khi người dùng xác nhận lịch; các bước này chưa tới vì đang BLOCKED.

## Bảo toàn dữ liệu sau nâng cấp

- Tất cả 15 file trong backup trước nâng cấp còn hiện diện sau cài đặt; 14 file giữ nguyên hash.
- File duy nhất đổi là `data/meta-connections.json`, do migration schema 1 → 2; kết quả sau migration có 0 account và 0 Page. Database nội dung, uploads và các file còn lại trong backup không đổi.

## Việc còn chờ

1. Chủ dự án hoàn tất Meta App/developer role và callback HTTPS được Meta chấp nhận; nếu không chọn public callback, cần quyết định hướng Desktop Login/webview.
2. Khi Meta sẵn sàng, kết nối Page thật, xác minh quyền; xin duyệt chính xác nội dung/ảnh/Page trước khi đăng đúng một bài và tạo lịch được người dùng xác nhận.
Không commit/push và không deploy Internet.