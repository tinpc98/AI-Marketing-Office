# Trạng thái triển khai AI Marketing Office V3.0

Cập nhật lần cuối: 2026-12-23 (Asia/Ho_Chi_Minh). Nền code trước đợt này là commit `cb9a4fb` trên nhánh local `main`.

## Tóm tắt nghiệm thu

- Đã bổ sung luồng Meta OAuth/TokenVault/Graph client, publishing service, scheduler, UI kết nối Meta, lịch lô, trạng thái xuất bản và Poster Studio lưu PNG vào Media Library. Các đường đi này được kiểm tra tự động với mock; Meta và Chromium thật chưa được nối/chạy.
- Kiểm tra Windows: `npm test` 48/48, lint PASS, TypeScript/Vite build PASS. Chunk lớn nhất 510.05 kB minified vẫn vượt cảnh báo 500 kB.
- Một lần chạy Codex CLI thật được người dùng duyệt đã thất bại trước khi app-server khởi động do `Access is denied` dưới `%CODEX_HOME%\tmp\arg0-windows`. Không có bài hoặc output run; không thử lần hai.
- Không kết nối Meta, không phê duyệt/xuất bản Facebook và không triển khai Internet.

## Trạng thái theo giai đoạn

| Phase | Trạng thái | Ghi chú |
|---|---|---|
| 00 — Rà soát và bảo toàn | PASS | Đợt làm việc bắt đầu trên V3 foundation `cb9a4fb`; các dữ liệu vận hành và nội dung cũ được giữ nguyên. |
| 01 — Sửa lỗi nền tảng | PASS | Các kiểm tra V1, repository recovery, path/upload checks, task validation và lịch duyệt hiện có vẫn PASS trong suite. |
| 02 — AI execution engine | PARTIAL | Health probe xác nhận Codex CLI 0.179.0/ChatGPT. Một lệnh thật đã được thử, nhưng CLI thoát trước khi tạo run do quyền truy cập thư mục tạm; chưa xác nhận nội dung AI hoặc đồng bộ Kho Content. Job: `JOB-20261223-001-882303f0`. |
| 03 — Quản lý đa Fanpage | PARTIAL | CRUD/import/export, tách thương hiệu, catalog nhóm nội dung và batch còn hoạt động; lint/build PASS. Browser smoke test chưa chạy. |
| 04 — Meta Graph API | PARTIAL | Có OAuth state, token mã hóa AES-256-GCM, quản lý kết nối/Page, permission, sync và insights service. Test dùng Graph mock; Meta App/credentials/Page thật và OAuth HTTPS callback chưa cấu hình. |
| 05 — Xuất bản Facebook | PARTIAL | Adapter có text/photo/multi-photo/link methods, approval hash, review/Page permission gates, atomic claim và trạng thái unknown không retry. Kho Content hiện gắn một media cho mỗi bài nên multi-photo chưa nối end-to-end vào UI/model bài. Mặc định live publish tắt; chưa gọi Graph thật. |
| 06 — Scheduler | PARTIAL | Có worker, lịch lô, chống claim trùng, recovery qua restart, overdue và retry một lần khi Meta trả rate-limit rõ ràng. Unit systemd là mẫu; chưa chạy worker trên Ubuntu hoặc với Meta thật. |
| 07 — Sản xuất content hàng loạt | PARTIAL | Batch, topic theo Page, custom category, dedup và feedback memory có sẵn. Lần Codex thật thất bại nên không xác nhận được một bài AI mới. |
| 08 — Thiết kế ảnh/video | PARTIAL | Poster Studio có 10 mẫu × 4 kích thước, font stack có fallback, SVG safety checks, PNG save/download và attach vào bài; quyền logo mặc định cần kiểm tra. API test dùng renderer giả. Chưa kiểm tra Chromium hoặc font tiếng Việt thực trên Ubuntu; chưa có video render. |
| 09 — Thống kê và UI/UX | PARTIAL | Dashboard/Kho Content/Lịch hiển thị trạng thái xuất bản, overdue và batch scheduling; insights service có allowlist. Chưa có số liệu Meta thật hoặc browser E2E. |
| 10 — Kiểm thử và nghiệm thu | PARTIAL | Windows: V1 14/14, Backend 30/30, deployment 4/4, lint và build PASS. Linux, Ubuntu systemd, Chromium thật, Facebook thật và Internet deployment chưa kiểm thử. |

## Báo cáo kiểm thử

Chi tiết lệnh và giới hạn kiểm thử ở [TEST-REPORT.md](TEST-REPORT.md). Cấu hình Codex và lỗi lần chạy thật ở [CODEX-SETUP.md](CODEX-SETUP.md). Hướng dẫn Ubuntu ở [DEPLOYMENT-UBUNTU.md](DEPLOYMENT-UBUNTU.md).

## Phân loại kết quả

### A. Đã kiểm chứng

- Bộ test tự động Windows: 48/48 PASS; lint và production build PASS.
- Các đường đi Meta/scheduler/poster đã kiểm thử bằng mock hoặc renderer giả.
- Kiểm tra Codex CLI version/login status trên Windows; lần `codex exec` thật có log lỗi và trạng thái job rõ ràng.

### B. Code/config đã có, chưa xác minh tích hợp thật

- Meta OAuth, mã hóa token, Page sync/link, Graph publishing và insights.
- Scheduler/service mẫu, Nginx/HTTPS mẫu, Ubuntu backup/restore, Chromium headless và font fallback.
- UI kết nối Meta, review gate, lịch lô, publication status, PNG Media Library.

### C. Chưa triển khai hoặc chưa kiểm chứng

- Job AI thật thành công và đồng bộ nội dung vào Kho Content.
- Meta App, OAuth callback trên HTTPS, Page thật, token permissions, Facebook live publishing và insights thật.
- Ubuntu 24.04 E2E, systemd thực tế, Chromium PNG render và font tiếng Việt thực.
- Nginx/HTTPS Internet deployment.

Các hạn chế này cần môi trường/quyền tương ứng và không được tính là PASS. Không chạy lại Codex vì phê duyệt hiện tại chỉ cho phép đúng một lần; mọi lần chạy tiếp theo cần được chủ dự án yêu cầu riêng.
