# FIX 01 — Facebook multi-account và xuất bản

Ngày kiểm tra: 23-12-2026 (Asia/Ho_Chi_Minh, +07:00).

## Phase 00 — Rà soát và bảo toàn

**Trạng thái: PASS.** Đã đọc `AGENTS.md`, `README.md`, `ROADMAP.md`, tài liệu Meta/Windows/desktop và rà soát các module OAuth, Graph API, TokenVault, kết nối Page, publishing, scheduler cùng giao diện hiện có. Không reset, xóa, commit hoặc push.

- Nhánh `main`, HEAD `3deee03`. Có 32 file đã sửa và các file mới chưa commit từ công việc Windows 3.0.3 trước đó. Những thay đổi đó được giữ nguyên; FIX 01 sẽ bổ sung lên working tree hiện tại.
- Bản desktop đang cài được xác minh qua phiên desktop cục bộ là **3.0.3**. Service báo Facebook `not_configured`; `PUBLISHING_ENABLED=false`, `SCHEDULER_ENABLED=false`, autostart off.
- Đã tạo backup `backup-20261223T150658Z-3c0c90` tại `%LOCALAPPDATA%\AI Marketing Office\backups\`. Manifest và SHA-256 của cả 6 file đã được kiểm tra bằng `readAndVerifyBackup`. Backup gồm DB chính/phụ, trạng thái kết nối Meta, thư mục uploads, hồ sơ Fanpage, catalog/template và output. Không restore hay thay dữ liệu.
- Workspace hiện không có hồ sơ Fanpage JSON hoặc output run. `data/meta-connections.json` là schema 1, `connection: null`, `pages: []`. Khóa `meta.key` hiện có trong profile, nhưng không có token kết nối nào được lưu.
- `META_APP_ID`, `META_APP_SECRET` và `META_REDIRECT_URI` đều chưa cấu hình trong profile. Vì vậy UI hiện khóa nút OAuth và service báo `not_configured`; đây là blocker trực tiếp cho kết nối thật trên máy này. Không có Page thật nào để đồng bộ hoặc đăng thử.

## Nguyên nhân kỹ thuật đã xác nhận

1. Repository dùng một trường toàn cục `connection`, không có danh sách tài khoản. Mỗi OAuth callback gọi `saveConnection()` để thay toàn bộ `state.connection` và `state.pages`; `disconnect()` xóa tất cả. Thêm tài khoản thứ hai theo cách hiện tại sẽ ghi đè kết nối thứ nhất.
2. API status, verify, import, link, sync và disconnect không nhận `account_id`. Page token chỉ có một bản ghi cho mỗi Page, không lưu nguồn tài khoản. Publishing lấy một token từ kết nối toàn cục.
3. OAuth hiện là Authorization Code phía server. App Secret được đọc từ `settings.env`; không có màn hình cấu hình bảo mật. Giao diện chuyển cửa sổ ứng dụng sang URL Facebook bằng `window.location.assign`, không mở browser mặc định theo yêu cầu mới.
4. Backend desktop chỉ bind loopback. Redirect URI phía server phải là HTTPS nhưng profile chưa có callback đã đăng ký. Chưa xác minh được một cấu hình Facebook Login dùng browser hệ thống và callback local hợp lệ mà không cần host/tunnel công khai; không tự tạo public callback.
5. Adapter Graph đã có đăng văn bản, một ảnh và nhiều ảnh qua `/feed` + `/photos`; nhưng LivePublishingService chỉ lấy một media asset cho mỗi bài, nên multi-photo chưa nối end-to-end. Lịch và publication record là theo từng post/page, nhưng chưa có composer thủ công nhiều Page và chưa có pause riêng từng Page.
6. Page discovery đã theo cursor và giới hạn 20 trang kết quả. Chống trùng Page ID và checklist/hash duyệt đã có, cần giữ khi chuyển sang schema nhiều tài khoản.

## Đối chiếu tài liệu Meta hiện hành

Kiểm tra ngày 23-12-2026:

- Meta công bố Graph API hiện hành là `v27.0`; client đang mặc định `v27.0`. [Graph API docs](https://developers.facebook.com/docs/graph-api) · [Versioning](https://developers.facebook.com/docs/graph-api/guides/versioning)
- Đăng lên Page yêu cầu Page Access Token, `pages_manage_posts`, `pages_read_engagement`, `pages_show_list` và tài khoản phải có task `CREATE_CONTENT`. [Page Feed reference](https://developers.facebook.com/docs/graph-api/reference/page/feed/)
- Tài liệu Login cho desktop mô tả webview và redirect đặc biệt `https://www.facebook.com/connect/login_success.html`; desktop flow dùng `response_type=token`. Code hiện tại lại dùng Authorization Code server-side. Cần chốt cấu hình thật trước khi bật OAuth production, đặc biệt vì yêu cầu FIX 01 muốn mở browser hệ thống. [Meta manual login flow](https://developers.facebook.com/documentation/facebook-login/guides/advanced/manual-flow)
- Permission chưa được duyệt chỉ dùng được với người có role trên App; dùng với người ngoài role cần quyền truy cập phù hợp qua App Review. [App Review](https://developers.facebook.com/docs/resp-plat-initiatives/app-review/introduction/)

## Trạng thái các phase

| Phase | Trạng thái | Ghi chú |
|---|---|---|
| 00 — Rà soát và bảo toàn | PASS | Backup profile 6 file đã xác minh SHA-256; không restore hay thay dữ liệu ứng dụng. |
| 01 — Multi-account | PASS | Schema v2, migration schema 1 có sidecar backup, dedupe Page ID và nhiều account grant trên một Page. |
| 02 — OAuth và credential | PARTIAL | Secret/token được vault bảo vệ và không trả về Frontend. DPAPI CurrentUser trả lỗi Windows 2 trên runner nên fail-closed; chưa có Meta App/callback đã đăng ký. |
| 03 — Trung tâm Facebook | PASS | Có tổng quan, account, Page, cấu hình Meta và trạng thái quyền. |
| 04 — Đồng bộ Page | PASS | Link profile có kiểm tra, giữ profile thủ công, dedupe Page và account-level state. |
| 05 — Composer/publishing | PASS phần local; BLOCKED live | Draft, caption riêng, nhiều ảnh, per-Page pause và kiểm tra xác nhận; publishing mặc định tắt. |
| 06 — Scheduler Windows | PASS phần an toàn | Dry-run và trạng thái pause/recovery được kiểm tra; không bật scheduler/live publish. |
| 07 — Kiểm thử | PASS automation; BLOCKED browser E2E | 14 V1, 44 backend và 10 deployment/desktop tests pass. Chrome/Edge CDP target crash trên runner. |
| 08 — Facebook thật | BLOCKED | Chưa có Meta App, callback HTTPS, Page token hoặc quyền thật. Không có bài nào được đăng. |
| 09 — Installer | PASS build; chưa cài | EXE 3.1.0 x64 và SHA-256 được tạo, kiểm tra PE/hash; chưa cài đè bản 3.0.3 hoặc chạy smoke test cài đặt. |

## Bằng chứng build và kiểm thử

- `npm test`: PASS — 14 V1 + 44 backend + 10 deployment/desktop (68 tổng).
- `npm run lint`: PASS.
- TypeScript `tsc --noEmit`: PASS.
- Vite production build: PASS; còn cảnh báo chunk JavaScript 516.36 kB sau minify.
- Windows 3.1.0 installer: `release/AI-Marketing-Office-3.1.0-win-x64.exe`, 23,679,472 bytes; SHA-256 `301fa00d798b81ba8af3568af2088308614c3831e7d0bb7b5faddf4e7ec1fe99`.
- EXE unsigned; build không cài ứng dụng. Bản cài đang chạy vẫn là 3.0.3.
- Browser E2E không pass: Chrome GPU process/DevTools target crash trên runner. Linux/Ubuntu tests không chạy vì runner không có distro WSL/Ubuntu phù hợp. Không dùng lỗi browser để kết luận UI runtime đã nghiệm thu.

Facebook LIVE vẫn bị chặn cho đến khi chủ dự án cấu hình Meta App/callback và cấp quyền Page. Không mở Internet, không kết nối Page thật, không lên lịch hoặc đăng bài.