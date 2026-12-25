# AI Marketing Office V4.0 — trạng thái Phase A/B

Ngày cập nhật: 2026-12-24 (Asia/Ho_Chi_Minh)

## Trạng thái tổng quát

| Hạng mục | Trạng thái | Bằng chứng / giới hạn |
|---|---|---|
| Bảo toàn dữ liệu | PASS | Backup trước cài 3.1.6 `backup-20261224T060801Z-f72da0`: 15 tệp, manifest/hash PASS. Backup trước cài 3.1.5 `backup-20261224T060209Z-c56a10` cũng PASS. |
| FIX 02 source/build | PASS | Source/installer 3.1.6; 80/80 test, lint, TypeScript, Vite build, NSIS PE x64 và checksum PASS. EXE SHA-256 `9f1d0e0560d47b250e5e65825450333e2b6862b7edb3aaf5cf56b5d46a536b7d`. |
| Repo | PASS | Giữ private; không có `LICENSE`; không commit/push. SIWC local không chứng minh cần public repo, nhưng quyền dùng client SIWC trực tiếp chưa xác nhận. |
| Windows đang cài | PASS, phiên bản 3.1.6 | Backend/shortcut PASS; Codex CLI 0.172.0, 9 model, 2 usage window. UI giữ login, lưu `gpt-6.3-astra`, và hiển thị campaign trong màn hình Trưởng phòng/Kho Content/Kho Media. |
| Phase A — Facebook | BLOCKED | Chưa có Meta App/developer role/Page permission/callback đã xác minh. Không kết nối Page thật hoặc đăng/schedule Facebook. |
| Phase B — ChatGPT UI | PASS Windows thật | Account hiện tại còn kết nối; không mở OAuth/đăng xuất. `gpt-6.3-astra` được chọn và lưu từ UI. |
| Phase B — bảy Agent | PASS một campaign | Minh, Nam, Linh, Mai, Huy, An chạy thật; Vy skipped vì brief không yêu cầu video. 3 bài được ghi vào Kho Content. |
| Scheduler AI | PASS một lần live | Job `JOB-20261224-002-95c81f64` được claim đúng lịch 13:14:23 và hoàn tất 13:26:42 Asia/Ho_Chi_Minh; không tạo job lặp. |
| Hình ảnh | PASS template; AI image BLOCKED | Poster Template Studio render PNG. Không coi poster template là ảnh AI tạo sinh. |

## Phase A — Facebook

FIX 01 và FIX 01.1 giữ trạng thái **BLOCKED do Meta**. Meta App và quyền Page thực tế chưa xác minh trong đợt này. Mọi nội dung AI vẫn chỉ chờ duyệt trong Kho Content; lịch nội bộ không được báo là lịch Facebook. Không mở Backend ra Internet.

## Phase B — provider ChatGPT/Codex

Provider hiện tại là Codex CLI chính thức đăng nhập bằng ChatGPT, không dùng API key. CLI mà app ưu tiên là `%APPDATA%\npm\node_modules\@openai\codex\bin\codex.js`, `codex-cli 0.172.0`; PATH của IDE có `0.179.0`. Schema của CLI thực tế xác nhận các phương thức App Server được tích hợp. Chi tiết kỹ thuật và giới hạn live nằm trong [FIX-02-CHATGPT-AGENTS.md](FIX-02-CHATGPT-AGENTS.md).

Codex App Server nhận luồng login chính thức, app mở URL OpenAI trong browser mặc định và chờ completed/updated notification. UI mới không đọc cookie, session browser hoặc mật khẩu. Logout/đổi tài khoản có cảnh báo vì hồ sơ Codex được các ứng dụng khác dùng chung.

Model catalog/hạn mức đọc live: 9 model, 2 usage window. UI chọn và lưu `gpt-6.3-astra` thành công trên 3.1.6. Việc kiểm tra account/model không mở OAuth và không đăng xuất.

Một bài football evergreen đã được chạy thật trước đó với quyền riêng cho đúng một bài, lưu vào Kho Content `ready_for_review`; không đăng Facebook. Không chạy lại job này. Campaign ba bài đã duyệt chạy đúng một lần qua Scheduler: FPT-01 Internet và FPT-02 WiFi `ready_for_review`; FPT-03 FPT Play `blocked` vì thiếu dữ liệu sản phẩm đã xác minh. Huy render 3 PNG 1080×1080 bằng Poster Template Studio; media có `rights_status=needs_check`. Page `fpt-football` là cấu hình mẫu, chưa xác minh tên thật; không có Page Facebook thật kết nối.

## Điều phối 7 vai trò

Minh → Nam → Linh → Mai → Huy → Vy (chỉ khi brief cần video) → An. Mỗi bước là một lượt provider riêng và nhận tệp từ bước trước. Backend ghi role event sau khi provider chạy thật; đầu ra thiếu thì đánh dấu lỗi. An có thể yêu cầu Mai sửa một lần; request được lưu trên job/UI.

Huy tạo poster spec; Backend dùng template cục bộ render PNG. Vy phải tạo tệp kịch bản thật nếu job yêu cầu video, nếu không bước bị đánh dấu thất bại. Vai trò bị bỏ qua được hiển thị cùng lý do. Đây là điều phối nhiều bước trên cùng provider/tài khoản, không phải bảy tiến trình AI độc lập.

## Scheduler AI

Job chỉ được lên lịch sau xác nhận người dùng, thời gian bắt buộc là UTC+07:00. Scheduler trong Backend claim trạng thái `scheduled` trước khi gọi queue. Nếu process restart sau claim, recovery chuyển job queued sang interrupted để người dùng quyết định chạy lại; không tự requeue và không đăng Facebook. Đã xác minh live đúng một job `JOB-20261224-002-95c81f64`, trigger `ai_scheduler`, hoàn tất 13:26:42 Asia/Ho_Chi_Minh. Test này chạy trên Backend Windows đang hoạt động; không chứng minh 24/7 hoặc reboot recovery.

## Kiểm thử source và Windows

Kết quả mới nhất được ghi trong [TEST-REPORT.md](TEST-REPORT.md). Build mặc định gặp `EPERM` ở runner vì tiến trình test chạy dưới `desktop-fcj6gbj\codexsandboxoffline`, còn `FrontEnd/dist` và phần project thuộc hồ sơ Admin; runner có thể đọc nhưng không ghi/dọn các thư mục đó. Vite config loader đã chuyển sang `runner` để tránh ghi file cấu hình tạm trong `node_modules/.vite-temp`; build dưới tài khoản có quyền ghi project là đường kiểm chứng phù hợp. Đây là ranh giới ACL của runner trên Windows, không phải lỗi compile TypeScript.

`npm run test:desktop` PASS trên 3.1.6. Chrome headless UI PASS với model save, màn hình Trưởng phòng, Kho Content và Kho Media. Build có 80/80 tests, lint, TypeScript và Vite production PASS.

## Bước tiếp theo

1. Giữ Facebook live `BLOCKED` cho đến khi Meta App, quyền developer/Page và callback hợp lệ được xác minh.
2. Bài FPT Play còn `blocked` đến khi chủ dự án bổ sung thông tin sản phẩm được xác minh; không tự suy diễn.

## FIX 03 update — Facebook Extension & Native Planner

Updated: 2026-12-24 (+07:00)

| Hạng mục | Trạng thái | Bằng chứng / giới hạn |
|---|---|---|
| MV3 POC và loopback bridge | PASS | Chrome/Edge Native Messaging host đăng ký HKCU; shim kiểm origin; host chỉ đọc Backend 3.1.6. |
| Edge 159 UI smoke | PASS | Profile thử riêng tải popup, kết nối Backend, hiển thị Page local chưa xác minh và 0 bài approved. |
| Chrome 159 UI smoke | BLOCKED trong tự động hóa | Chrome chính thức 137+ bỏ cờ --load-extension; cần người dùng Load unpacked qua chrome://extensions. Chưa cài trong profile Chrome thật của người dùng. |
| Content -> caption/poster -> Planner | BLOCKED do dữ liệu | Có 3 ready_for_review, 1 blocked, 0 approved; cả 3 poster rights_status = needs_check; Page fpt-football chưa xác minh. Không có handoff live. |
| Xác nhận lịch Facebook | BLOCKED | Không có Page thật đã xác minh và không có bài đủ điều kiện. Không đăng hoặc hẹn lịch. |
| Build app / installer | NOT RUN | Chỉ thay Extension và tài liệu; không build EXE mới. |

Chi tiết và bằng chứng: [FIX-03-FACEBOOK-EXTENSION.md](FIX-03-FACEBOOK-EXTENSION.md). FIX 03 không thay đổi AI provider, Agent orchestration, Scheduler hay Facebook API integration.
