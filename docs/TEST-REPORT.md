# Báo cáo kiểm thử cục bộ

Ngày chạy gần nhất: 2026-12-23 (Asia/Ho_Chi_Minh).

## Bản desktop trên Ubuntu 24.04.4

Đã chạy 50/50 kiểm thử, lint và production build. [Báo cáo desktop](DESKTOP-ACCEPTANCE.md) bao gồm thử nghiệm dpkg cách ly, trình duyệt Chrome, systemd user và dữ liệu. Các mục Windows bên dưới ghi nhận đợt kiểm thử mã nguồn trước đó.

## Đã chạy trên Windows

- `npm test`: PASS, V1 validator 14/14, Backend 30/30 và deployment 4/4 (48 test tổng cộng). Backend gồm Codex provider environment/sandbox, Meta OAuth và TokenVault, Graph mock, publish gates/idempotency/ambiguous timeout, scheduler/restart/overdue/rate limit, poster API với renderer giả, batch scheduling và repository recovery.
- `npm run lint`: PASS.
- `npm run build`: TypeScript và Vite production build PASS. Chunk lớn nhất 510.05 kB minified / 165.28 kB gzip, cao hơn ngưỡng cảnh báo 500 kB.
- Multi-photo publish adapter được test bằng mock; UI/model Kho Content hiện chỉ gắn một media mỗi bài.
- Codex CLI health: `codex-cli 0.179.0`, đăng nhập ChatGPT được xác nhận. Đã thử đúng một job sau khi người dùng xác nhận; job thất bại trước khi khởi tạo app-server do `Access is denied` trong `%CODEX_HOME%\tmp\arg0-windows`. Không có run output, không có bài được tạo/đồng bộ. Không thử lần hai.
- Backend chỉ chạy tạm trên `127.0.0.1:3001` trong lúc gọi job; đã dừng sau đó. Meta đang `not_configured`; không có request tới Meta, không phê duyệt/đăng bài Facebook.

## Chưa chạy trong đợt Windows trước khi đóng gói

- Linux/Ubuntu tests: WSL chưa có Linux distro nên chưa xác minh cài dependency, systemd, font hay Chromium trên Ubuntu.
- Chromium PNG render thật và browser E2E: chưa chạy; máy Windows không tìm thấy Chromium/Chrome trong PATH. Poster API được test với renderer giả.
- Meta OAuth/live Graph/insights, Facebook thật, HTTPS/Nginx ngoài local và Internet deployment: chưa chạy. Meta tests dùng fetch mock; systemd/Nginx là cấu hình mẫu chưa cài vào host.

Kết quả này xác nhận tự động hóa hiện có trên Windows, không phải nghiệm thu toàn bộ V3 hoặc xác nhận vận hành production.
