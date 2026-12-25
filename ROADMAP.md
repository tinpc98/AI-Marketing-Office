# Lộ trình AI Marketing Office V3

## Ưu tiên V4.0 — Phase A/B (24/12/2026)

Phase A vẫn **BLOCKED do Meta**. Phase B chạy trên Windows 3.1.6: account ChatGPT còn kết nối, model `gpt-6.3-astra` lưu thành công; đúng một campaign ba bài đã chạy qua Scheduler. Minh/Nam/Linh/Mai/Huy/An chạy thật, Vy skipped; hai bài ở `ready_for_review`, bài FPT Play blocked do thiếu căn cứ sản phẩm, và ba poster template PNG đã vào Kho Media. Không đăng Facebook, không gửi tin nhắn, không dùng API tính phí hoặc mở dịch vụ ra Internet. Tình trạng mới nhất: [docs/V4-IMPLEMENTATION-STATUS.md](docs/V4-IMPLEMENTATION-STATUS.md).

Ngày cập nhật: 2026-12-24 (Asia/Ho_Chi_Minh, +07:00). Chi tiết FIX 02 ở [docs/MASTER-IMPLEMENTATION-STATUS.md](docs/MASTER-IMPLEMENTATION-STATUS.md).

## Trạng thái hiện tại

- **Phase 00 — PASS**: đã sao lưu dữ liệu, giữ lịch sử V1 và checkpoint V2.1.
- **Phase 01 — PASS**: checklist duyệt, validation, đồng bộ task, snapshot hash, cập nhật JSON nguyên tử, bảo vệ local API và hotline đã được xử lý.
- **Phase 02 — PASS có giới hạn**: Codex App Server login/model UI đã kiểm trên Windows 3.1.6; một campaign thật chạy qua Scheduler bằng quota ChatGPT.
- **Phase 03 — PARTIAL**: fanpage CRUD/import/export và brand memory có sẵn; Chrome smoke cho Trưởng phòng/Kho Content/Kho Media PASS, Fanpage live chưa kiểm vì Meta BLOCKED.
- **Phase 04 — PARTIAL**: mock-only Graph tests có; OAuth/Token Vault/live Graph chưa làm do chưa có Meta App/permissions/credentials.
- **Phase 05 — PARTIAL**: manual dry-run preflight có; publishing thật luôn tắt.
- **Phase 06 — PARTIAL**: one-shot AI Scheduler đã chạy thật một lần trên Windows; chưa nghiệm thu 24/7/reboot, không gắn với Facebook scheduling.
- **Phase 07 — PARTIAL**: một campaign 3 bài đã chạy; Internet/WiFi chờ duyệt, FPT Play bị chặn do thiếu căn cứ sản phẩm. Chưa mở rộng sang batch lớn.
- **Phase 08 — PARTIAL**: Poster Template Studio render 3 PNG tiếng Việt trên Windows; Linux Chromium/font chưa chạy thử và chưa render video.
- **Phase 09 — PARTIAL**: dashboard/analytics local hoạt động; số liệu Facebook thật chưa có. Chunk lớn nhất 509 kB minified sau khi giảm từ 1,13 MB.
- **Phase 10 — PARTIAL**: 80/80 automated tests, lint, TypeScript/build và Chrome UI PASS trên Windows; Linux/Ubuntu acceptance chưa chạy.

## FIX 01 — Facebook multi-account & publishing (2026-12-23)

Bảng trạng thái này là trạng thái hiện tại của nhánh Facebook; các dòng lộ trình tổng quát phía trên ghi nhận tiến độ Master V3 trước FIX 01.

- **PASS — Multi-account:** schema v2, backup/migration schema 1, dedupe theo Page ID, nhiều account grant trên cùng Page và ngắt account riêng. Test bao phủ một account/20 Page và 10 account/20 Page.
- **PASS — Trung tâm Facebook và composer:** account/page state, reverify, link profile, per-Page pause, draft, caption riêng, nhiều ảnh, upload vào Kho Media và xác nhận trước đăng/lên lịch. Publishing vẫn mặc định off.
- **PARTIAL — Meta OAuth/credentials:** secret/token không lộ về Frontend; Windows DPAPI CurrentUser fail-closed. Runner hiện tại trả Windows error 2 khi ProtectData, và chưa có Meta App/callback HTTPS nghiệm thu.
- **PASS — Automated checks:** 14 V1 checks, 44 backend tests và 10 deployment/desktop tests đã pass; lint, TypeScript và Vite production build pass.
- **BLOCKED — Browser E2E:** Chrome/Edge trên runner crash khi mở CDP target; không có kết quả browser E2E được tính là PASS.
- **BLOCKED — Facebook LIVE:** chưa có Meta account/Page/token/permission thật, Post ID hoặc lịch live; không có bài nào được đăng.
- **PASS build — Installer:** 3.1.0 x64 đã build và qua PE/SHA-256; chưa cài đè 3.0.3. Artifact/hash ở `release/README.md`.

Chi tiết bằng chứng và các blocker nằm trong [báo cáo FIX 01](docs/FIX-01-FACEBOOK.md), [hướng dẫn Meta](docs/META-FACEBOOK-SETUP.md) và [hướng dẫn Windows](docs/INSTALL-WINDOWS.md).
## Nguyên tắc mở rộng

1. Bắt đầu bằng một Fanpage và ba bài; không mở rộng chỉ dựa trên dữ liệu mẫu.
2. Task và bài mới là `draft`/chờ review; quyền duyệt cuối thuộc về người dùng.
3. Graph API, OAuth, publish thật và analytics thật chỉ mở sau khi có quyền Meta hợp lệ và xác nhận riêng.
4. Không dùng OpenAI API trả phí hoặc API key dự phòng; không đưa cookie/token vào AI hay Git.
5. Backend mặc định local-only, bind `127.0.0.1`; không bật live publish. Nginx/HTTPS/systemd là cấu hình mẫu, chưa triển khai ra Internet.

## Tiếp theo

- Hoàn thiện test output validation, queue và restart recovery cho Codex provider.
- Bổ sung browser test harness cục bộ nếu cần; công cụ hiện tại không cung cấp node_repl/Playwright.
- Chạy Linux test và kiểm tra Chromium/font trên Ubuntu; giữ live publish tắt.
- Bổ sung render video, pagination/performance và quy trình tự lưu asset vào Kho Media.
- Tách phần chunk 508 kB còn lại nếu performance đo thực tế cho thấy cần thiết.
