# Báo cáo kiểm thử AI Marketing Office 3.1.6

## FIX 02 — Windows 3.1.6 và một campaign Scheduler thật — 24/12/2026

- `npm test`: **PASS 80/80** (14 validator, 53 backend, 13 deployment/desktop).
- `npm run lint`: **PASS**. `tsc --noEmit`: **PASS**.
- `npm run build`: **PASS** với Vite `--configLoader runner`, 3,058 modules; còn cảnh báo chunk 516.76 kB.
- `npm run release`: **PASS**. `release/AI-Marketing-Office-3.1.6-win-x64.exe`: 23,694,460 bytes; SHA-256 `9f1d0e0560d47b250e5e65825450333e2b6862b7edb3aaf5cf56b5d46a536b7d`. PE x64, sidecar và `SHA256SUMS` PASS.
- Backup trước cài 3.1.5: `backup-20261224T060209Z-c56a10`, 15 tệp, manifest/hash PASS. Backup trước cài 3.1.6: `backup-20261224T060801Z-f72da0`, 15 tệp, manifest/hash PASS.
- 3.1.5 không khởi động được vì release payload thiếu `desktop/codex-provider.mjs`; lỗi được sửa trong builder và có regression assertion trong test. Bản 3.1.6 đã cài đè thành công.
- `npm run test:desktop`: **PASS** trên bản cài 3.1.6; Backend ready, Codex CLI 0.172.0 authenticated, 9 model, 2 usage window, publishing off.
- Chrome headless trên Windows: **PASS**. Tài khoản hiện tại được giữ, không mở OAuth/đăng xuất; model `gpt-6.3-astra` chọn và lưu thành công. Màn hình Trưởng phòng hiển thị job và tiến độ Agent; Kho Content có 3 bài; Kho Media có 3 PNG template.
- Campaign duy nhất `JOB-20261224-002-95c81f64` / run `run-20261224-002-95c81f64` được Scheduler claim lúc 13:14:23 và hoàn tất lúc 13:26:42 Asia/Ho_Chi_Minh. Sync báo thêm 3 bài.
- Agent Minh, Nam, Linh, Mai, Huy, An thực thi thật; Vy `skipped` vì không yêu cầu video. An ghi validator PASS. FPT-01 Internet và FPT-02 WiFi ở `ready_for_review`; FPT-03 FPT Play ở `blocked` vì kho chưa có mô tả sản phẩm được xác minh.
- Huy tạo ba PNG 1080×1080 bằng Poster Template Studio. `generation_method=poster_template_studio`; không phải ảnh AI tạo sinh. Media đánh dấu `rights_status=needs_check`.
- Page đích `fpt-football` là cấu hình mẫu, chưa xác minh Page Facebook thật. Không gọi Facebook/Messenger, không đăng hoặc lên lịch Facebook, không dùng API tính phí, không tạo campaign khác, không triển khai Internet, không commit/push.

Chi tiết Phase A/B và tình trạng SIWC ở [V4-IMPLEMENTATION-STATUS.md](V4-IMPLEMENTATION-STATUS.md).

## Windows 3.1.4 — lịch sử corrective

UI Windows 3.1.3 phát hiện lỗi chọn/lưu model khi chưa có default. 3.1.4 sửa state fallback nhưng bản cài tiếp tục phát hiện provider production chưa nhận `settingsPath`; lỗi đó được sửa ở 3.1.5. 3.1.5 sau cài đặt phát hiện thiếu helper trong payload; builder/test được sửa và 3.1.6 đã cài, kiểm tra thành công.

## Windows 3.1.3 — lịch sử cài đặt và smoke FIX 02

- Đã cài sau khi người dùng xác nhận; backup trước đó `backup-20261224T042608Z-d857df`, DB hash khớp trước cài.
- `npm run test:desktop`: PASS; app 3.1.3, Codex 0.172.0, account ready, 9 model, 2 usage windows, scheduler/publishing false.
- Chrome headless Windows: PASS render ChatGPT card, model/quota; không có hướng dẫn Ubuntu. Test thao tác model cho thấy lỗi save khi model mặc định chưa có; lỗi đã được sửa trong 3.1.4.
- Không mở OAuth, không logout, không chạy campaign và không gọi Facebook.

## Windows 3.1.2 — build, install và UI smoke

- Installer: `release/AI-Marketing-Office-3.1.2-win-x64.exe`, 23,681,530 byte; SHA-256 `ca9631f24bafa1fc02551918806bf165fe05ca63feda5d816e7c9192e5d1e04d`. Builder kiểm PE/architecture; sidecar và `SHA256SUMS` khớp.
- Cài đè: PASS sau khi kiểm backup 15 file; `v2-db.json` sau cài giữ nguyên hash. Shortcut Desktop và Start Menu cùng trỏ tới launcher 3.1.2.
- `npm run test:desktop`: PASS; service 3.1.2, Codex CLI 0.172.0 ChatGPT ready, autostart off. Scheduler và publishing được xác nhận false.
- Codex app-server probe live: PASS, 9 visible model và 2 usage windows. Không chạy inference hay task AI trong kiểm thử này.
- `node scripts/windows-desktop-ui-smoke.mjs`: PASS trên Chrome headless Windows; trang `/service` hiển thị card ChatGPT và kết quả model/hạn mức, không hiển thị hướng dẫn Ubuntu. Profile browser tạm được dọn.
- Facebook live: BLOCKED do Meta; không kết nối, lên lịch hoặc đăng bài.

Ngày: 23/12/2026 (Asia/Ho_Chi_Minh).

## Windows build và kiểm thử cục bộ

- `npm test`: PASS — V1 14/14, Backend 39/39, desktop/deployment 9/9.
- `npm run lint`: PASS, không có lỗi hoặc warning ESLint.
- `npm run build`: PASS — TypeScript và Vite production. Chunk lớn nhất 515.33 kB minified / 166.54 kB gzip; Vite giữ cảnh báo kích thước chunk 500 kB.
- `npm run release`: PASS — tạo `release/AI-Marketing-Office-3.0.3-win-x64.exe`, 23,631,534 byte. SHA-256: `74c71aee54a1297716d7f2bc81588f5bc0e818d2fa6c03f45bb6b3520b30b5ce`.
- NSIS: 3.13. Bootstrap PE là x86 theo định dạng NSIS; payload Node.js đã kiểm tra là Node v22.24.0 win-x64 và dependency cài bằng lockfile với `--os=win32 --cpu=x64`. Installer từ chối Windows không phải x64.
- Cài thử: thành công ở `%LOCALAPPDATA%\Programs\AI Marketing Office`; tạo shortcut Desktop và Start Menu. Không có cài đặt/dữ liệu cũ trước bước này. Dữ liệu mới nằm tại `%LOCALAPPDATA%\AI Marketing Office`; chưa chép hay commit dữ liệu người dùng.
- `npm run test:desktop`: PASS trên bản đã cài. Xác nhận phiên bản 3.0.3, Backend loopback `127.0.0.1:39831`, Codex CLI `0.172.0` đăng nhập ChatGPT và startup off. Test bật/tắt startup rồi phục hồi về trạng thái ban đầu.
- Mở ứng dụng bằng launcher bình thường: Chrome mở app window với tiêu đề AI Marketing Office; Backend lắng nghe loopback. Không chạy tác vụ AI trong lần smoke test này.

## Tính năng ngoài phạm vi smoke test

- Bản 3.0.3 chưa được test khởi động lại Windows hoặc đăng nhập lại để nghiệm thu hành vi Run-at-logon sau reboot. Tùy chọn chỉ được ghi vào HKCU và mặc định tắt.
- Health probe xác nhận CLI đã cài/đăng nhập, không chứng minh hoàn tất một job. Lần gọi Codex từ đợt phát triển trước thoát trước khi tạo output do lỗi quyền thư mục tạm; bản desktop 3.0.3 không thử lại. Chỉ tạo/chạy task thật sau xác nhận riêng.
- Không gọi Meta/Facebook, không kết nối Page thật, không bật xuất bản/Scheduler và không deploy backend ra Internet.
- Poster renderer và icon dùng Chrome/Edge headless; không chạy kiểm thử hình ảnh end-to-end hoặc kiểm tra mắt từng poster. Windows font probe xác nhận Arial có mặt, chưa kiểm tra mọi glyph/font thay thế.
- EXE chưa ký Authenticode. Tệp EXE bị Git ignore; checksum được ghi riêng. Chưa push hay phát hành ra Internet.
- Ubuntu/Linux build và tests không chạy trong đợt này theo scope Windows 3.0.3. Tài liệu/bản Ubuntu cũ là lịch sử, không phải nghiệm thu bản hiện tại.

## FIX 01 / Windows 3.1.0

Ngày: 23/12/2026 (Asia/Ho_Chi_Minh).

- `npm test`: PASS — V1 14/14, Backend 44/44, deployment/desktop 10/10 (68 tổng).
- `npm run lint`: PASS.
- TypeScript `tsc --noEmit`: PASS.
- Vite production build: PASS; chunk lớn nhất 516.36 kB minified / 166.77 kB gzip, cảnh báo Vite trên 500 kB còn lại.
- `npm run release`: PASS — EXE x64 23,679,472 bytes, SHA-256 `301fa00d798b81ba8af3568af2088308614c3831e7d0bb7b5faddf4e7ec1fe99`.
- Installer chưa được cài; bản 3.0.3 hiện hành được giữ nguyên. EXE unsigned và chưa phát hành Internet.
- Browser E2E BLOCKED do Chrome/Edge CDP target crash trên runner.
- Facebook LIVE BLOCKED: chưa có Meta App/callback/Page token; không kết nối hoặc đăng bài thật.

## FIX 01.1 / Windows 3.1.1 Facebook Live Readiness

Ngày: 24/12/2026 (Asia/Ho_Chi_Minh).

- `npm test`: PASS — V1 14/14, Backend 45/45, deployment/desktop 12/12 (71 tổng).
- `npm run lint`: PASS.
- TypeScript `tsc --noEmit`: PASS; Vite production build: PASS, bundle warning khoảng 516.48 kB minified / 166.80 kB gzip.
- Chrome 159 headless/CDP dưới tài khoản Windows `Admin`: PASS với isolated profile trên preview và trên app đã cài 3.1.1. Test app thật hiển thị wizard qua authenticated Backend API, DPAPI=true, Meta chưa cấu hình, không có hướng dẫn Ubuntu/settings.env.
- DPAPI native/runtime dưới Admin: PASS. Trên 3.1.1 đã lưu App Secret giả, restart Backend, service đọc lại được qua CurrentUser DPAPI; sau đó xóa credential giả. Service restart PASS; Windows reboot chưa chạy. Lỗi Windows 2 thuộc runner khác identity/profile app user.
- Backup cài đặt 3.0.3: `backup-20261224T012909Z-be0722`; 9 manifest item được SHA-256 verifier xác nhận.
- Bảo toàn dữ liệu: 15 file từ backup vẫn tồn tại sau nâng cấp; 14 hash không đổi. `data/meta-connections.json` migration schema 1→2; 0 account/0 Page. Nội dung DB và các file khác giữ nguyên.
- EXE 3.1.1: PASS build, 23,680,761 bytes, SHA-256 `205278ee155791cb6b80f4b8cbdcc4f4115819bc023f0a2d95543b66d57d19f9`; sidecar và SHA256SUMS khớp. Đã cài sau khi người dùng xác nhận; `npm run test:desktop` PASS, xác nhận Backend 3.1.1, shortcut, Codex CLI và startup off. Scheduler/publishing off.
- Kết nối Facebook thật: BLOCKED do Meta (chưa có App/callback/developer role). Đăng bài thật: chưa thực hiện.
- Chưa triển khai Internet, commit hoặc push.

Chi tiết: [FIX-01.1-FACEBOOK-LIVE.md](FIX-01.1-FACEBOOK-LIVE.md).
