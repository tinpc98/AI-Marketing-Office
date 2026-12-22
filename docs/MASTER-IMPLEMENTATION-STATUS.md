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
| 01 — Sửa lỗi nền tảng | PASS | Checklist duyệt đơn/hàng loạt, task validation, sync partial/cancelled, snapshot SHA-256 gồm byte media, reschedule invalidation, ghi JSON tuần tự + backup, local Host/Origin/path/upload checks, hotline migration và hồi quy đã triển khai. Backend tests 8/8 PASS; V1 validator tests 13/13 PASS trước các chỉnh sửa phase và được chạy lại ở Phase 10. |
| 02 — AI execution engine | IN_PROGRESS | Codex CLI 0.179.0 được tìm theo PATH, `codex login status` xác nhận ChatGPT; môi trường tiến trình được lọc, timeout/cancel được kiểm thử. Chưa chạy tác vụ Codex thật; cần hoàn thiện kiểm tra output/queue/recovery và tài liệu vận hành. |
| 03 — Quản lý đa Fanpage | PARTIAL | CRUD, import/export, nhóm, hồ sơ và kế hoạch batch đã có; chủ đề vẫn phụ thuộc catalog tĩnh. |
| 04 — Meta Graph API | BLOCKED | Có thể xây lớp và mock; OAuth/live access cần Meta App, credentials và quyền Page chưa có. |
| 05 — Xuất bản Facebook | BLOCKED | Chưa có kết nối Meta thật; giữ xuất bản thật tắt. |
| 06 — Scheduler | TODO | Chưa có worker xuất bản; cần chế độ dry-run và cổng an toàn mặc định tắt. |
| 07 — Sản xuất content hàng loạt | PARTIAL | Có chia batch và dò trùng; cần bảo đảm chủ đề theo từng page và bộ nhớ phản hồi. |
| 08 — Thiết kế ảnh/video | PARTIAL | Media Library và script có; chưa có template engine đầy đủ. |
| 09 — Thống kê và UI/UX | PARTIAL | Dashboard, lịch và analytics hiện có; số liệu Meta thật phụ thuộc Phase 04. |
| 10 — Kiểm thử và nghiệm thu | TODO | Cần bổ sung hồi quy; E2E Facebook thật bị block cho tới khi có quyền và xác nhận riêng. |

## Nhật ký checkpoint

- Baseline được chạy ngày 2026-12-22; xem kết quả ở checkpoint ban đầu phía trên.
- Không thay đổi hồ sơ thương hiệu hoặc nội dung cũ trước khi tạo backup.
- Checkpoint V2.1 `38d7532` giữ nguyên trạng thái đã có trước khi làm V3.
- Phase 01: Backend `npm test` 8/8 PASS; Frontend ESLint, TypeScript và production build PASS; bundle Ant Design 1,131.67 kB (gzip 354.32 kB) vẫn vượt ngưỡng cảnh báo 500 kB. Codex CLI hiện được xác minh 0.179.0 / ChatGPT qua `codex login status`; không chạy sinh nội dung thật.
- Mỗi Phase cần cập nhật trạng thái, thay đổi và kết quả kiểm thử thực tế tại đây.

## Việc tiếp theo

1. Hoàn thiện Phase 02 provider/queue/recovery mà không chạy nội dung AI thật.
2. Mở rộng catalog chủ đề động trong Phase 03.
3. Giữ Meta OAuth, xuất bản thật và số liệu Meta ở trạng thái BLOCKED cho đến khi có credentials/quyền hợp lệ và xác nhận riêng.
