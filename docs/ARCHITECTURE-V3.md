# Kiến trúc AI Marketing Office V3

Ngày cập nhật: 2026-12-22.

## Các lớp hiện có

- **Frontend**: React, TypeScript, Vite và Ant Design. Dev server chỉ bind `127.0.0.1:5173`; proxy `/api` tới backend cục bộ.
- **Backend**: Node.js/Express, bind `127.0.0.1:3001`, kiểm tra Host và Origin loopback.
- **Cross-platform**: Node launchers dùng `path` và `process.execPath`, provider Codex dò native executable qua `PATH` trên Windows/Linux. `WORKSPACE_ROOT`, `DATA_DIR`, `HOST`, `PORT`, `APP_ALLOWED_HOSTS` và `APP_ALLOWED_ORIGINS` cấu hình theo môi trường.
- **Repository**: `JsonMarketingRepository` ghi state JSON theo hàng đợi trong process, dùng revision để từ chối stale write và tạo backup trước khi thay file.
- **AI execution**: `AgentOrchestrator` tạo task/job; `JobQueue` chỉ chạy job sau hành động xác nhận; `TaskDispatcher` chuẩn bị sandbox chỉ chứa skill, workflow, catalog và hồ sơ page được chọn; `JobRunner` xác thực đầu ra trước khi import.
- **Nguồn V1**: `output/<run-id>/` vẫn là lịch sử bất biến. V2 nhập kết quả vào `data/v2-db.json`, không tự duyệt bài.

## Luồng task

1. Người dùng tạo task hoặc batch; backend kiểm tra ID page, chủ đề, danh mục nội dung, ngày, số bài, provider và format.
2. Job mặc định `pending`; task chưa gửi tới provider cho tới khi người dùng xác nhận chạy.
3. Provider tạo đầu ra trong sandbox. Codex CLI chỉ được chọn khi status xác nhận đăng nhập ChatGPT; môi trường con bị giới hạn và có timeout.
4. Validator kiểm tra bài, nguồn, assets, topic chuẩn và danh mục nội dung.
5. Kết quả hợp lệ được đồng bộ vào V2; thiếu hoặc sai một phần được ghi đúng trạng thái.
6. Người dùng xem checklist nguồn/quyền tài nguyên, sửa bài, duyệt thủ công và lập lịch nội bộ.
7. Không có Graph API hay publisher thật. Preflight scheduler tùy chọn chỉ đọc state theo chu kỳ; không đổi trạng thái, gọi mạng hoặc đăng bài.

## Lưu trữ

- `knowledge/fanpages/`: hồ sơ thương hiệu riêng từng page.
- `knowledge/topics.json`: mã chủ đề chuẩn.
- `knowledge/content-categories.json`: nhóm nội dung chi tiết, có thể thêm/sửa/ngừng dùng trong Settings.
- `data/v2-db.json`: task, job, bài, media metadata, feedback và lịch.
- `data/backups/`: bản sao dữ liệu vận hành và hồ sơ trước khi thay đổi đợt này.
- `output/`: run V1/AI; không ghi đè run đã tồn tại.

## Poster SVG cục bộ

`PosterTemplateStudio` lấy danh mục từ `GET /api/poster-templates` và gửi trường chữ/màu đến `POST /api/poster-templates/render`. Backend dựng SVG thuần vector bằng danh sách template cố định, escape XML, kiểm tra màu và giới hạn độ dài theo kích thước; phản hồi được tải về sau thao tác của người dùng. Không nhúng URL, ảnh hoặc logo, không ghi file tự động vào Kho Media hay `output/`. Preview hiển thị SVG trong thẻ ảnh; output cần được người dùng kiểm tra trước khi dùng cho bài.

`POST /api/poster-templates/render-png` dùng Chromium/Chrome headless cài trên máy Backend nếu có `CHROME_BIN` hoặc binary phù hợp trong `PATH`. Render chỉ chạy dưới user thường, dùng font Noto Sans trước fallback Arial/sans-serif và từ chối script, event attributes, file nhúng hay URL ngoài.

## Ubuntu service và dữ liệu

`deploy/systemd/` chứa Backend service, read-only preflight service và backup timer. Systemd restart service khi lỗi và có thể enable khi boot. `scripts/backup.mjs` tạo manifest SHA-256; `scripts/restore.mjs` yêu cầu `--confirm-restore`, verify file trước khi restore và giữ snapshot trước restore. Nginx config chỉ là mẫu; backend tiếp tục bind loopback và chỉ chấp nhận public Host/Origin khi allowlist được cấu hình tường minh.

## Giới hạn toàn vẹn

Revision lock chỉ phối hợp ghi trong một process backend cục bộ; không dùng nhiều backend instance đồng thời. Backup `.bak` hỗ trợ phục hồi gần nhất. Trước khi bật multi-user hoặc chạy nhiều instance, cần chuyển lưu trữ sang database có transaction và kiểm thử phục hồi.

## Ranh giới tích hợp chưa triển khai

Meta App, OAuth consent, token vault, Graph API client, media publishing, live post, insights và scheduler background đều chưa có. Các chức năng này đang `BLOCKED` hoặc `PARTIAL` trong status file. Chỉ bật sau khi có app/permissions hợp lệ, lưu trữ credential an toàn và xác nhận người dùng riêng cho đăng bài.
