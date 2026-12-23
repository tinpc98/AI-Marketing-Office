# Kiến trúc AI Marketing Office V2

## 1. Tổng quan hệ thống
AI Marketing Office V2 mở rộng trực tiếp trên nền tảng dữ liệu và quy trình của V1 mà không làm thay đổi hay phá vỡ cấu trúc V1:
- **V1 (Cơ sở dữ liệu & Sản xuất nội dung)**: `AGENTS.md`, `.agents/skills/`, `knowledge/`, `workflows/`, `scripts/check.mjs`, `scripts/log-activity.mjs`, `output/<run-id>/`.
- **V2 BackEnd (`BackEnd/`)**: Node.js + Express (`http://127.0.0.1:3001`), chỉ lắng nghe trên localhost. Tách lớp `MarketingRepository` (`JsonMarketingRepository` lưu trữ tại `data/v2-db.json` và `data/uploads/`) để sẵn sàng chuyển đổi sang MongoDB trong giai đoạn sau.
- **V2 FrontEnd (`FrontEnd/`)**: React 18 + TypeScript + Vite + Ant Design + Tailwind CSS + React Router (`http://127.0.0.1:5173`), kết nối `/api/*` qua Vite proxy.

## 2. Nguyên tắc tách biệt dữ liệu & an toàn
- File `output/<run-id>/posts.json` của V1 là nguồn đọc chuẩn, **không bị V2 ghi đè**.
- Trạng thái quản lý V2 (`draft`, `ready_for_review`, `revision_requested`, `approved`, `rejected`, `blocked`) và caption chỉnh sửa lưu độc lập trong `data/v2-db.json`.
- Mọi chỉnh sửa nội dung hoặc thay đổi poster trên bài đã duyệt tự động hủy hiệu lực duyệt cũ (`v2_status -> revision_requested`, `approved_at -> null`) và yêu cầu kiểm duyệt lại.
- Đồng bộ V1 (`POST /api/sync/v1`) chạy lại `validatePosts()` và `validateActivityLog()` của V1 trước khi nhập; từ chối run lỗi schema; nhập idempotent không trùng lặp và bảo toàn chỉnh sửa của người dùng.
- Truy cập file Media được sandbox nghiêm ngặt trong `output/` và `data/uploads/` qua `fs.realpathSync()`, chặn mọi path traversal (`..`, đường dẫn tuyệt đối, tệp ngoài vùng cho phép).

## 3. Khởi động nhanh trên Windows và Linux
1. Cài Node.js 22+ và dependency theo lockfile của từng package:
   ```text
   npm ci --prefix BackEnd
   npm ci --prefix FrontEnd
   ```
2. Khởi chạy đồng thời BackEnd và FrontEnd từ PowerShell, Windows Terminal hoặc POSIX shell:
   ```text
   node scripts/start-v2.mjs
   ```
   `start-v2.ps1` vẫn có thể dùng như wrapper tiện lợi trên Windows. Không dùng chung `node_modules` giữa các hệ điều hành. Vận hành dài hạn trên Ubuntu xem [DEPLOYMENT-UBUNTU.md](DEPLOYMENT-UBUNTU.md).
3. Mở trình duyệt truy cập: `http://127.0.0.1:5173` (API BackEnd: `http://127.0.0.1:3001`).

## 4. Đề xuất giai đoạn V3 — Kết nối Facebook (Meta Graph API)
Khi sẵn sàng kết nối Facebook thật:
1. Thay `JsonMarketingRepository` bằng `MongoMarketingRepository` triển khai cùng interface `MarketingRepository`.
2. Thêm bảng/collection `page_tokens` mã hóa AES-256-GCM (lưu trên máy chủ bảo mật, không đưa vào Git), lấy quyền tối thiểu `pages_manage_posts`, `pages_read_engagement`.
3. Xây dựng Scheduler Worker với khóa idempotency (`publish_idempotency_key`), **chỉ được phép xuất bản bản ghi có `v2_status === "approved"` và khớp `approved_hash` hiện hành**.
4. Ghi log request/response từ Meta Graph API, hỗ trợ retry có backoff khi gặp lỗi tạm thời, và nút hủy lịch trước giờ đăng.
