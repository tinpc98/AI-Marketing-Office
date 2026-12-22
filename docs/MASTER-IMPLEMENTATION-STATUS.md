# Trạng thái triển khai AI Marketing Office V3.0

Cập nhật lần cuối: 2026-12-22 (Asia/Ho_Chi_Minh)

## Checkpoint ban đầu

- Nền tảng tại `HEAD`: V2 foundation (`0fe641d`). Working tree đã có thay đổi V2.1 đáng kể trước khi bắt đầu lượt này; các thay đổi đó được giữ lại và kiểm tra trước khi tạo checkpoint.
- V1 validator: 13/13 test PASS.
- Backend: 4/4 test PASS.
- Frontend: ESLint PASS; TypeScript và production build PASS. Vite cảnh báo chunk Ant Design trên 500 kB.
- Dữ liệu vận hành: `data/v2-db.json` có sẵn, 1 hồ sơ fanpage trong repo, 1 run V1 trong `output/`.
- Codex CLI, phương thức đăng nhập, Meta credentials và quyền Page chưa được xác minh.
- Không có Facebook thật được kết nối; không chạy provider AI thật hoặc xuất bản bài.

## Trạng thái Phase

| Phase | Trạng thái | Ghi chú |
|---|---|---|
| 00 — Rà soát và bảo toàn | PASS | Backup vận hành/thương hiệu/run V1 được tạo; baseline và diff được rà soát; checkpoint V2.1 là `38d7532`. |
| 01 — Sửa lỗi nền tảng | PASS | Checklist duyệt đơn/hàng loạt, task validation, sync partial/cancelled, snapshot SHA-256 gồm byte media, reschedule invalidation, ghi JSON tuần tự + backup, local Host/Origin/path/upload checks, hotline migration và hồi quy đã triển khai. |
| 02 — AI execution engine | PARTIAL | Codex CLI 0.179.0 được tìm theo PATH, `codex login status` xác nhận ChatGPT; môi trường tiến trình được lọc, timeout/cancel/queue/recovery có kiểm thử. Chưa chạy tác vụ Codex thật nên chưa xác nhận output AI thực tế hoặc quota. |
| 03 — Quản lý đa Fanpage | PARTIAL | CRUD/import/export/brand separation và batch đã có; catalog nhóm nội dung động được tích hợp vào Settings, task, prompt và validator. Browser smoke test chưa chạy. |
| 04 — Meta Graph API | PARTIAL | Mock Graph Client test-only phân biệt connection/permission/token/rate limit/ambiguous timeout và idempotency. OAuth/Token Vault/live Graph còn BLOCKED do chưa có Meta App, credentials hay quyền Page. |
| 05 — Xuất bản Facebook | PARTIAL | Endpoint/UI dry-run kiểm tra bài đến hạn, hash/checklist và không ghi trạng thái; live publish luôn tắt, network request bằng 0. Xuất bản thật BLOCKED do chưa kết nối Meta và chưa có xác nhận riêng. |
| 06 — Scheduler | PARTIAL | Có manual dry-run scan và lịch nội bộ; không có background worker vì cấu hình AGENTS cấm tự động nền. Missed-post recovery/worker thật chưa triển khai. |
| 07 — Sản xuất content hàng loạt | PARTIAL | Batch giới hạn, chủ đề riêng theo page, category code tùy chỉnh, dedup và feedback memory đã có; chưa chạy batch qua AI thật. |
| 08 — Thiết kế ảnh/video | PARTIAL | Media Library, kịch bản video và Poster Template Studio SVG cục bộ đã có 10 mẫu × 4 kích thước, preview/tải SVG, escape văn bản và validation chống cắt nội dung. Chưa render PNG/video, chưa dùng ảnh/logo nhúng; cần browser E2E. |
| 09 — Thống kê và UI/UX | PARTIAL | Dashboard, lịch và analytics hiện có; số liệu Meta thật phụ thuộc Phase 04. |
| 10 — Kiểm thử và nghiệm thu | PARTIAL | Backend 14/14 test, V1 validator 14/14, Frontend lint/build PASS; chưa có browser E2E vì node_repl/browser tool không khả dụng, và không chạy Facebook thật. |

## Nhật ký checkpoint

- Baseline được chạy ngày 2026-12-22; xem kết quả ở checkpoint ban đầu phía trên.
- Không thay đổi hồ sơ thương hiệu hoặc nội dung cũ trước khi tạo backup.
- Checkpoint V2.1 `38d7532` giữ nguyên trạng thái đã có trước khi làm V3.
- Phase 02/03/05/06/08/10: Backend `npm run test:backend` 14/14 PASS; `node --test scripts/check.test.mjs` 14/14 PASS; Frontend ESLint, TypeScript và production build PASS. Poster engine/API kiểm thử escape nội dung, validation, header bảo vệ và không ghi asset. Chunk lớn nhất 508.80 kB (165.00 kB gzip), vẫn còn cảnh báo 500 kB.
- Codex CLI 0.179.0 / ChatGPT được xác minh; không chạy `codex exec` thật. Meta mock chạy trong test, không gọi mạng. Publication dry-run trả 0 network requests và không sửa bài.
- Browser E2E không chạy: skill `computer-use` yêu cầu `node_repl`, nhưng tool này không có trong phiên; Playwright/Puppeteer cũng không được cài trong Frontend.
- Mỗi Phase cần cập nhật trạng thái, thay đổi và kết quả kiểm thử thực tế tại đây.

## Việc tiếp theo

1. Có thể bổ sung browser test harness cục bộ nếu người dùng muốn cài công cụ; hiện chưa cài browser automation dependency.
2. Bổ sung render PNG/video và pagination/performance cho data lớn; SVG poster hiện tải được nhưng chưa tự lưu vào Kho Media.
3. Giữ Meta OAuth/live publish/insights ở trạng thái chưa triển khai đến khi có quyền và xác nhận; không chạy scheduler nền.
