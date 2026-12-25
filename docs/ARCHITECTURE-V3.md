# Kiến trúc AI Marketing Office V3

Ngày cập nhật: 2026-12-23.

Release 3.0.3 hiện nhắm Windows x64. Linux launcher, systemd và Ubuntu deployment material còn trong source để giữ lịch sử, nhưng không được build/test trong đợt này.

## Các lớp hiện có

- **Frontend**: React, TypeScript, Vite và Ant Design. Dev server chỉ bind `127.0.0.1:5173`; proxy `/api` tới backend cục bộ.
- **Backend**: Node.js/Express, bind `127.0.0.1:3001`, kiểm tra Host và Origin loopback.
- **Windows desktop 3.0.3**: Node launcher dùng `path` và `process.execPath`; Backend desktop bind `127.0.0.1:39831`. Codex dò CLI chính thức từ PATH hoặc npm global trong `%APPDATA%`. Linux launchers còn trong repository, không thuộc release hiện tại.
- **Repository**: `JsonMarketingRepository` ghi state JSON theo hàng đợi trong process, dùng revision để từ chối stale write và tạo backup trước khi thay file.
- **AI execution**: `AgentOrchestrator` tạo task/job; `JobQueue` chỉ chạy job sau hành động xác nhận; `TaskDispatcher` chuẩn bị sandbox chỉ chứa skill, workflow, catalog và hồ sơ page được chọn; `JobRunner` xác thực đầu ra trước khi import.
- **Nguồn V1**: `output/<run-id>/` vẫn là lịch sử bất biến. V2 nhập kết quả vào `data/v2-db.json`, không tự duyệt bài.

## Luồng task

1. Người dùng tạo task hoặc batch; backend kiểm tra ID page, chủ đề, danh mục nội dung, ngày, số bài, provider và format.
2. Job mặc định `pending`; task chưa gửi tới provider cho tới khi người dùng xác nhận chạy.
3. Provider tạo đầu ra trong sandbox. Codex CLI chỉ được chọn khi status xác nhận đăng nhập ChatGPT; môi trường con bị giới hạn và có timeout.
4. Validator kiểm tra bài, nguồn, assets, topic chuẩn và danh mục nội dung; `review.md` cùng `activity.jsonl` hợp lệ là điều kiện nhập.
5. Kết quả hợp lệ được đồng bộ vào V2; thiếu hoặc sai một phần được ghi đúng trạng thái.
6. Người dùng xem checklist nguồn/quyền tài nguyên, sửa bài, duyệt thủ công và lập lịch nội bộ.
7. Publishing chỉ hoạt động khi `PUBLISHING_ENABLED=true`, Meta status là connected, Page có task đăng và bài còn approved hash hợp lệ. Mỗi publish-now có xác nhận; lỗi timeout chuyển unknown outcome.
8. Scheduler Worker chạy trong process Backend khi `SCHEDULER_ENABLED=true`; lúc restart bài quá hạn thành overdue và trạng thái publishing thành unknown outcome. Chỉ rate limit rõ ràng có tối đa một retry. Preflight service vẫn read-only.

## Lưu trữ

- `knowledge/fanpages/`: hồ sơ thương hiệu riêng từng page.
- `knowledge/topics.json`: mã chủ đề chuẩn.
- `knowledge/content-categories.json`: nhóm nội dung chi tiết, có thể thêm/sửa/ngừng dùng trong Settings.
- `data/v2-db.json`: task, job, bài, media metadata, feedback và lịch.
- `data/backups/`: bản sao dữ liệu vận hành và hồ sơ trước khi thay đổi đợt này.
- `output/`: run V1/AI; không ghi đè run đã tồn tại.

## Poster SVG cục bộ

`PosterTemplateStudio` lấy danh mục từ `GET /api/poster-templates`, preview SVG và dùng hồ sơ Fanpage/topic để điền màu, hotline, footer có xác minh. Logo không tự chèn nếu chưa có file/quyền. Người dùng có thể tải SVG/PNG hoặc lưu PNG vào `data/uploads/` và gắn vào bài. Asset mới mặc định `rights_status=needs_check`; việc gắn asset vào bài đã duyệt hủy hash approval cũ.

`POST /api/poster-templates/render-png` dùng Chromium/Chrome headless cài trên máy Backend nếu có `CHROME_BIN` hoặc binary phù hợp trong `PATH`. Render chỉ chạy dưới user thường, dùng font Noto Sans trước fallback Arial/sans-serif và từ chối script, event attributes, file nhúng hay URL ngoài.

Route thật và việc lưu Media Library được kiểm tra với renderer giả. Chromium/PNG render thật, font Noto Sans và browser E2E chưa chạy trên Windows/Ubuntu trong phiên này.

## Meta adapter và xuất bản

Graph client, OAuth, state chống CSRF, TokenVault AES-256-GCM, connection repository riêng, Page discovery, Insights, đăng text/link/photo/multi-photo và publisher đã có implementation. Test dùng fetch mock/DI; chưa gọi Meta thật. Kho Content hiện lưu một media attachment cho mỗi bài; multi-photo method chưa được nối vào UI/model bài. Token chỉ nằm dạng mã hóa trong `data/meta-connections.json`, key ở environment ngoài backup. UI không nhận token.

Publishing và scheduler mặc định tắt. Unknown outcome không retry; page identity, Page task, V2 approval, hash, checklist và media được kiểm tra lại trước publish. In-process repository mutex chỉ phối hợp một Backend process; không chạy nhiều instance cùng ghi JSON.

## Ubuntu service và dữ liệu — lịch sử, chưa xác minh cho 3.0.3

`deploy/systemd/` chứa Backend service (worker tùy chọn chạy cùng process), read-only preflight service và backup timer. Systemd restart service khi lỗi và có thể enable khi boot. `scripts/backup.mjs` tạo manifest SHA-256, gồm ciphertext Meta connection nhưng không gồm encryption key; `scripts/restore.mjs` yêu cầu `--confirm-restore`, verify file trước khi restore và giữ snapshot trước restore. Nginx HTTPS config chỉ là mẫu; chưa nạp vào host hay triển khai Internet.

## Giới hạn toàn vẹn

Revision lock chỉ phối hợp ghi trong một process backend cục bộ; không dùng nhiều backend instance đồng thời. Backup `.bak` hỗ trợ phục hồi gần nhất. Trước khi bật multi-user hoặc chạy nhiều instance, cần chuyển lưu trữ sang database có transaction và kiểm thử phục hồi.

## Ranh giới tích hợp chưa hoàn tất

Chưa có Meta App ID/secret, app review, HTTPS redirect URI được cấu hình, token thật hay Page thật; vì vậy không thể nghiệm thu OAuth/Graph/publishing ngoài mock. UI website đã có publish-now và lịch lô nhưng live mode vẫn tắt. Không có user authentication; không đưa hệ thống ra Internet cho tới khi chủ dự án bổ sung access control và phê duyệt vận hành.
