# FIX 02 — ChatGPT Login và điều phối AI

Ngày cập nhật: 2026-12-24 (Asia/Ho_Chi_Minh)

## Phạm vi và quyết định

- Giữ repository GitHub private; không tạo `LICENSE`, không commit/push và không công khai source.
- Phase A Facebook vẫn `BLOCKED` do chưa có Meta App/quyền Page đã xác minh. Không gọi Graph API và không đăng bài.
- Provider dùng trong FIX 02 là Codex CLI chính thức đăng nhập ChatGPT qua Codex App Server. SIWC trực tiếp chưa được bật vì chưa xác minh được quyền cấp client cho dự án; đánh giá SIWC ở [OPEN-SOURCE-READINESS.md](OPEN-SOURCE-READINESS.md).
- Không dùng API key hoặc tự chuyển sang OpenAI API tính phí.

## Kết quả build, test và nâng cấp

- `npm test`: PASS 80/80 (14 validator, 53 backend, 13 deployment/desktop); lint, TypeScript, Vite build PASS. Chunk 516.76 kB còn cảnh báo.
- 3.1.6 cài thành công sau backup `backup-20261224T060801Z-f72da0` (15 tệp, manifest/hash PASS). EXE 23,694,460 bytes, SHA-256 `9f1d0e0560d47b250e5e65825450333e2b6862b7edb3aaf5cf56b5d46a536b7d`; PE x64, sidecar và checksum PASS.
- Lỗi model-save được phát hiện trên 3.1.3: UI fallback chưa cập nhật state. Bản 3.1.4 còn thiếu `settingsPath` trong desktop provider production path. Bản 3.1.5 tiếp tục phát hiện lỗi đóng gói thiếu `desktop/codex-provider.mjs`. 3.1.6 đóng gói helper và cài sau backup; cả Backend lẫn Windows UI smoke đều PASS.
- App đang cài là 3.1.6. `npm run test:desktop`: Backend ready, Codex CLI 0.172.0 authenticated, 9 model, 2 usage window, publishing off. UI giữ tài khoản ChatGPT hiện tại và chọn/lưu `gpt-6.3-astra`; không mở OAuth hoặc logout.
- Backup trước cài 3.1.5 `backup-20261224T060209Z-c56a10` và backup trước cài 3.1.6 `backup-20261224T060801Z-f72da0`: đều có 15 tệp, manifest/hash PASS.

## Tương thích Codex App Server

Ứng dụng thực tế chọn package npm chính thức ở `%APPDATA%\npm\node_modules\@openai\codex\bin\codex.js`, phiên bản `codex-cli 0.172.0`. PATH của IDE có `0.179.0`, nhưng không phải executable được app ưu tiên. Schema của CLI 0.172.0 xác nhận các thao tác managed ChatGPT login, completed/updated notification, cancel, logout, model list và rate-limit read. Tham chiếu: [Codex App Server](https://developers.openai.com/codex/app-server), [Codex CLI](https://developers.openai.com/codex/cli).

Source có client JSONL stdio riêng, mở trang `https://auth.openai.com` do App Server trả về, không xử lý mật khẩu/token, không đọc cookie và không log stderr của Codex. Giao diện có đăng nhập, trạng thái, hủy, đăng xuất/đổi tài khoản sau xác nhận, đọc model/hạn mức, chọn và lưu model mặc định. Đăng xuất có thể ảnh hưởng công cụ khác dùng chung hồ sơ Codex Windows; giao diện cảnh báo trước.

Model mặc định chỉ lưu slug trong tệp settings cục bộ. Hạn mức chỉ hiển thị khi API account/rateLimits/read cung cấp; nếu không, UI nêu rõ cách xem Usage. Việc kiểm tra account/model không chạy inference và không tiêu thụ lượt tạo bài.

## Pipeline bảy vai trò

Mỗi vai trò được gọi bằng một lượt provider riêng theo thứ tự Minh → Nam → Linh → Mai → Huy → Vy → An. Các tệp kết quả được chuyển tiếp qua thư mục output của run. Nhật ký backend chỉ ghi bước sau khi provider thực thi; vai trò không cần thiết được ghi `skipped` với lý do.

- Minh phân tích brief; Nam nghiên cứu; Linh tạo lịch nội bộ; Mai tạo bản nháp; Huy tạo poster spec; Vy chỉ chạy khi yêu cầu video; An review và xuất `posts.json`.
- An có thể yêu cầu Mai sửa một lần. Yêu cầu sửa được lưu trên job và hiển thị trong nhật ký UI. Thiếu đầu ra bắt buộc làm bước thất bại/partial thay vì ghi hoàn tất.
- Poster Template Studio render PNG từ spec của Huy. Đây là poster từ template, không phải ảnh AI tạo sinh. Không có công cụ image generation được xác minh cho Codex/ChatGPT plan trong luồng hiện tại.
- Nội dung chỉ nhập Kho Content sau validator/sync và giữ chờ review. Không có bước tự đăng Facebook.

## Màn hình Trưởng phòng và scheduler

Màn hình điều phối hiển thị job, brief/kế hoạch, trạng thái từng vai trò, yêu cầu sửa, bài và media được sync theo run. Có thể dừng an toàn giữa các bước, tiếp tục hoặc hủy. Lịch chạy AI là one-shot theo `Asia/Ho_Chi_Minh` và được ghi rõ khác lịch đăng Facebook.

Scheduler cục bộ claim job `scheduled` thành `queued` bằng cập nhật trạng thái trước khi gọi worker. Job đã claim không được claim lần hai; job còn queued khi Backend crash được recovery thành `interrupted` và cần người dùng xác nhận lại để tránh chạy trùng. Đã kiểm tra live đúng một job được chủ dự án duyệt: `JOB-20261224-002-95c81f64`, lên lịch 13:14:23 và hoàn tất 13:26:42 Asia/Ho_Chi_Minh với `triggered_by=ai_scheduler`. Đây là thử nghiệm trên Backend Windows đang chạy, không chứng minh 24/7/reboot recovery.

Kết quả: 3 bài được sync vào Kho Content; FPT-01 và FPT-02 ở `ready_for_review`, FPT-03 `blocked` vì thiếu mô tả FPT Play được xác minh. Huy tạo 3 PNG 1080×1080 qua Poster Template Studio (`generation_method=poster_template_studio`, rights `needs_check`). Không Facebook/Messenger/API tính phí. Page `fpt-football` là cấu hình mẫu, chưa phải Page Facebook thật.

## Kết quả kiểm thử live đã thực hiện

1. **Windows cài đặt và service: PASS** trên 3.1.6; account ChatGPT hiện tại còn kết nối, không logout/đổi tài khoản.
2. **Model UI: PASS**; `gpt-6.3-astra` được chọn và lưu vào settings cục bộ.
3. **Campaign Scheduler: PASS có giới hạn**; đúng một job, 3 bài, Scheduler chạy theo giờ Việt Nam. Agent Minh/Nam/Linh/Mai/Huy/An chạy thật; Vy skipped vì không có yêu cầu video.
4. **UI Trưởng phòng/Kho Content/Kho Media: PASS** bằng Chrome headless Windows. Có đủ 3 bài và 3 poster trong các màn hình tương ứng.
5. **Facebook live/schedule: BLOCKED** tới khi Meta App, developer role và Page permission được xác minh. Không có đăng bài, tin nhắn hoặc triển khai Internet.

Không dùng số liệu/giá/khuyến mại chưa xác minh. Hotline được phép dùng: `0342.582.999`.
