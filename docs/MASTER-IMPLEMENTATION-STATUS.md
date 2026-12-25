# Trạng thái triển khai AI Marketing Office V3

## Cập nhật Phase A/B V4.0 — 24/12/2026

| Phase | Trạng thái | Bằng chứng / giới hạn |
|---|---|---|
| A — Facebook | BLOCKED | Chưa có Meta App, callback và quyền Page thật. Không kết nối, đăng hoặc lên lịch Facebook. |
| B — AI provider và campaign | PASS có giới hạn | 3.1.6 giữ account ChatGPT, lưu model; đúng một campaign qua Scheduler chạy 6 vai trò thật, Vy skipped, 3 bài/3 poster được sync. Hai bài ready_for_review; bài FPT Play blocked do thiếu thông tin đã xác minh. |
| Test/install Windows | PASS | 80/80 test, lint, TypeScript, Vite build; 3.1.6 cài sau backup verify. Desktop smoke và Chrome UI kiểm model, Trưởng phòng, Kho Content/Kho Media đều PASS. |

Chi tiết trạng thái, backup, SIWC và các blocker xem [V4-IMPLEMENTATION-STATUS.md](V4-IMPLEMENTATION-STATUS.md), [FIX-02-CHATGPT-AGENTS.md](FIX-02-CHATGPT-AGENTS.md) và [TEST-REPORT.md](TEST-REPORT.md). Repo tiếp tục private và không có `LICENSE`; SIWC client trực tiếp chưa được xác nhận.

## Windows 3.0.3 — lịch sử kiểm thử (23/12/2026)

| Hạng mục | Trạng thái | Bằng chứng / giới hạn |
|---|---|---|
| Windows installer | PASS | `release/AI-Marketing-Office-3.0.3-win-x64.exe`, 23,631,534 byte; SHA-256 `74c71aee54a1297716d7f2bc81588f5bc0e818d2fa6c03f45bb6b3520b30b5ce`. NSIS bootstrap x86, payload Node/dependencies win-x64; chưa ký Authenticode. |
| Cài và mở ứng dụng | PASS | Cài theo user profile, tạo shortcut Desktop/Start Menu; launcher mở Chrome app window và Backend bind `127.0.0.1:39831`. |
| Service nền và autostart | PASS / PARTIAL | Backend và Scheduler sống sau khi đóng cửa sổ; HKCU Run toggle đã test bật/tắt và phục hồi off. Chưa reboot để nghiệm thu đăng nhập lại. Không có tác vụ trước đăng nhập. |
| Codex CLI | PASS health | Bản cài nhận `codex-cli 0.172.0`, ChatGPT auth ready. Chưa chạy job AI thật trong smoke test 3.0.3; job thử trước đó ở đợt phát triển thất bại trước output. |
| Test, lint, production build | PASS | `npm test` 62/62 (V1 14, Backend 39, desktop/deployment 9), `npm run lint`, `npm run build`. Vite cảnh báo chunk lớn nhất 515.33 kB. |
| Meta/Facebook và Internet | NOT RUN | Không gọi Meta, không bật live publishing/Scheduler, không deploy ra Internet. |
| Ubuntu/Linux | OUT OF SCOPE | Source Linux và tài liệu cũ còn trong repository; không build hoặc test Ubuntu cho 3.0.3. |

Chi tiết xem [TEST-REPORT.md](TEST-REPORT.md), [INSTALL-WINDOWS.md](INSTALL-WINDOWS.md) và [README.md](../README.md). Build chưa được commit hay phát hành Internet.

## Lịch sử trước Windows 3.0.3

Các mục Ubuntu và phiên bản dưới đây là biên bản của release cũ, không phải xác nhận hỗ trợ hoặc kiểm thử cho Windows 3.0.3. Nền code cục bộ trước đợt hiện tại là commit `3deee03` trên nhánh `main`.

## Quản lý Fanpage và gói Ubuntu 3.0.2 ngày 23/12/2026

| Hạng mục | Trạng thái | Phạm vi |
|---|---|---|
| Tạo và sửa Fanpage | PASS | Tái hiện lỗi `footer_scope` trên 3.0.1. Thử trực tiếp trên Chrome headless của Ubuntu 24.04.4 với gói 3.0.2. Đã tạo bằng tên, kiểm tra ID, chuẩn hóa URL, chặn trùng, sửa hotline, chủ đề, chân bài và hồ sơ cũ. |
| Bộ cài và nâng cấp | PASS | Đúng tệp trong release. Cài mới và nâng cấp cách ly qua dpkg từ 3.0.1, systemd user, kiểm tra dữ liệu, sao lưu, phục hồi, gỡ và đối chiếu SHA-256. [Biên bản kiểm thử](UBUNTU-3.0.2.md). |
| Kiểm tra mã | PASS | 58/58 bài kiểm thử tự động, lint và build frontend. Vite cảnh báo một tệp JS lớn 515,32 kB. |
| Nhập nhiều Page qua Meta | PARTIAL | Đã triển khai nút kết nối, hướng dẫn cấu hình, cấp quyền đọc, chọn và xác nhận nhập. Thử API bằng dữ liệu kiểm thử, đã kiểm tra màn hình thiếu cấu hình trên Ubuntu. Chưa kết nối tài khoản thật hoặc đăng bài. |
| Cài trên hệ thống đang dùng | PARTIAL | APT mô phỏng nhận nâng cấp. Không thay gói 3.0.1 đang vận hành. Chưa kiểm tra script quản trị toàn hệ thống hay reboot bản 3.0.2. |

## Khắc phục bộ cài Ubuntu 3.0.1 ngày 23/12/2026

- **BLOCKED** cho tệp DEB 3.0.0 hiện có. Đã tái hiện lỗi APT, phát hiện chuyển đổi UTF-8 và CRLF sau bước build. Tệp được cách ly, giữ nguyên nội dung.
- **PASS** trong phạm vi kiểm tra tệp và chạy cách ly gói 3.0.1. Xác minh SHA-256 tại `release/` trước và sau thử nghiệm, dpkg cài mới, GIO mở React, systemd user chạy Backend và Scheduler. [Báo cáo và bằng chứng](UBUNTU-3.0.1.md).
- **PARTIAL** cho cài toàn máy. APT đã mô phỏng thành công. Chưa chạy sudo apt install trên máy chính, hook quản trị hoặc reboot.

## Bổ sung 23/12/2026 — đóng gói desktop

Các kết quả bên dưới cập nhật riêng cho desktop. [Biên bản nghiệm thu](DESKTOP-ACCEPTANCE.md) ghi rõ môi trường, bằng chứng và phần chưa thử.

| Hạng mục | Trạng thái | Phạm vi |
|---|---|---|
| Build desktop 3.0.0 | PASS | NSIS x64 và DEB amd64, kiểm tra SHA-256, dependency cài sạch. Lint và build đạt, Vite cảnh báo 515,15 kB. 50/50 test tự động trên Ubuntu. |
| Windows thực tế | TODO | Chưa có máy Windows nghiệm thu bộ cài, UAC, khởi động cùng máy, nâng cấp và gỡ. |
| Ubuntu 24.04.4 | PARTIAL | dpkg dùng root cách ly, systemd user thật với đường dẫn tạm, GIO và Chrome headless, backup trong React, PNG 1080 × 1080. Chưa thử APT toàn hệ thống, linger và reboot. |
| Vận hành nền | PARTIAL | Worker khởi động, chống chạy trùng, pause/restart, phục hồi sau lỗi, đóng giao diện và dừng an toàn đã qua kiểm thử cách ly. Chưa chạy tác vụ xuất bản thật. |
| Phục hồi và migration | PASS | So sánh 22 tệp từ bản sao workspace và cấu trúc dữ liệu sau chuyển 2.1 → 3.0 trong thư mục tạm. Gỡ gói cách ly giữ kho dữ liệu. |
| Codex và Meta | PARTIAL | Đã thử Manual, CLI version/login/help tại môi trường phát triển và trường hợp CLI chưa có trong dịch vụ. Không chạy lại job thật và không gửi Graph API thật. |

## Tóm tắt nghiệm thu trước khi đóng gói

- Đã bổ sung luồng Meta OAuth/TokenVault/Graph client, publishing service, scheduler, UI kết nối Meta, lịch lô, trạng thái xuất bản và Poster Studio lưu PNG vào Media Library. Các đường đi này được kiểm tra tự động với mock; Meta và Chromium thật chưa được nối/chạy.
- Kiểm tra Windows: `npm test` 48/48, lint PASS, TypeScript/Vite build PASS. Chunk lớn nhất 510.05 kB minified vẫn vượt cảnh báo 500 kB.
- Một lần chạy Codex CLI thật được người dùng duyệt đã thất bại trước khi app-server khởi động do `Access is denied` dưới `%CODEX_HOME%\tmp\arg0-windows`. Không có bài hoặc output run; không thử lần hai.
- Không kết nối Meta, không phê duyệt/xuất bản Facebook và không triển khai Internet.

## Trạng thái theo giai đoạn trước khi đóng gói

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

## Phân loại kết quả trước khi đóng gói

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

Các hạn chế lịch sử không được tính là PASS cho release hiện tại. Smoke test 3.0.3 kiểm tra health và giao diện, không chạy job AI; mọi job mới cần xác nhận rõ trước khi thực thi.
