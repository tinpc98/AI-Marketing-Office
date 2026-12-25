# Nghiệm thu bản desktop 3.0.0

> **Biên bản lịch sử:** Kết quả 3.0.0 bên dưới đã được thay thế cho release mới. Xem trạng thái và test cục bộ của Windows 3.0.3 trong [TEST-REPORT.md](TEST-REPORT.md) và [MASTER-IMPLEMENTATION-STATUS.md](MASTER-IMPLEMENTATION-STATUS.md). Ubuntu history dưới đây không xác nhận hỗ trợ 3.0.3.

**Cập nhật 23/12/2026** — Gói Ubuntu 3.0.0 đã bị hỏng sau lần kiểm thử dưới đây. Dùng [bản 3.0.1 và kết quả kiểm thử mới](UBUNTU-3.0.1.md). Báo cáo này chỉ ghi nhận lần thử 3.0.0. Mã băm ban đầu lưu trong `release/quarantine/SHA256SUMS.original`.

| Gói | Bằng chứng | Kết luận |
|---|---|---|
| `AI-Marketing-Office-3.0.0-win-x64.exe` | NSIS 3.09 Unicode, 23.701.731 byte. 7-Zip kiểm tra thành công 767 tệp, có launcher, UI, Backend và node.exe. | **Đã build**, chưa chạy Windows. Chưa ký mã. |
| `ai-marketing-office_3.0.0_amd64.deb` | 38.047.416 byte. Đã chạy tệp bàn giao trên Ubuntu 24.04.4 LTS amd64 với dpkg root tạm, systemd người dùng và Chrome headless. | **Kiểm thử một phần**. Chưa nghiệm thu cài toàn máy hay reboot. |

## Điều kiện kiểm thử

- Node.js 22.24.0, dependency cài mới từ hai lockfile bên trong thư mục build. Bộ kiểm thử V1, Backend, deployment và desktop đạt **50/50**, gồm 48 kiểm thử hiện có và 2 kiểm thử mới. Lint và TypeScript/Vite production build thành công. Vite cảnh báo một chunk 515,15 kB trước gzip.
- Đã đối chiếu SHA-256, danh sách tệp, đủ 7 kỹ năng. Không có hồ sơ Fanpage của người dùng, output, dữ liệu chạy, tệp môi trường hay khóa trong hai bộ cài.
- `npm run test:desktop` chạy [kịch bản nghiệm thu](../scripts/desktop-smoke.mjs) trên gói Ubuntu. Test cần máy Ubuntu có systemd user, GIO, Chrome và cổng 39831 còn trống. Chỉ chạy với gói do chính bạn build và tin cậy. Test tạo một HOME, một cơ sở dữ liệu dpkg và một unit tạm rồi dọn chúng. Không chạy bằng root.
- Test sử dụng đường dẫn cài đặt thay thế và unit lấy từ gói với đường dẫn, HOME và PATH cách ly. Hook quản trị được bỏ qua khi DPKG_ROOT là thư mục tạm. Các test không thay cấu hình linger, không đóng phiên đăng nhập và không reboot máy.

## Ma trận 12 tiêu chí

| # | Tiêu chí | Kết quả trên Ubuntu |
|---|---|---|
| 1 | Cài phần mềm | PARTIAL · dpkg đã cài vào thư mục riêng trên Ubuntu thật. Chưa kiểm tra APT toàn máy hoặc hook quản trị với quyền root. |
| 2 | Mở từ biểu tượng | PARTIAL · `desktop-file-validate` đạt, `gio launch` thực thi tệp desktop đã đổi đường dẫn. Chrome headless hiển thị splash rồi React. Chưa bấm biểu tượng thủ công trên GNOME. |
| 3 | Dùng không cần IDE | PASS trong thử nghiệm cách ly · giao diện production, điều hướng Quản lý dịch vụ và xác nhận tạo bản sao trên trình duyệt. |
| 4 | Khởi động Backend | PASS · Node đi kèm, unit systemd user, localhost, kiểm tra vé dùng một lần, phiên và Origin. |
| 5 | Khởi động Scheduler | PASS với cấu hình thử nghiệm · Scheduler cùng tiến trình, tạm dừng, tiếp tục, lưu trạng thái qua restart. Không kết nối Page. |
| 6 | Giao nhiệm vụ AI | PARTIAL · Manual Antigravity tạo yêu cầu và chờ người dùng. Có kiểm thử provider giả. Chưa chạy tác vụ Codex tạo nội dung thật. |
| 7 | Lưu và phục hồi | PASS · sao lưu trên UI, phục hồi qua API, so sánh dữ liệu, lịch, media, hồ sơ, snapshot trước phục hồi và kiểm tra lỗi checksum. |
| 8 | Đóng giao diện | PASS · sau khi Chrome headless đóng, Backend trả cùng PID và tiếp tục xử lý. |
| 9 | Khởi động lại hệ điều hành | TODO · đã kiểm tra tự phục hồi khi tiến trình bị kết thúc đột ngột. Chưa kiểm tra boot thực tế. |
| 10 | Nâng cấp | PARTIAL · dpkg nâng từ gói đánh dấu 2.9.9 mô phỏng, cài lại gói 3.0.0 và thử migration schema 2.1. Chưa nâng từ bản desktop phát hành trước đó. |
| 11 | Gỡ an toàn | PARTIAL · dpkg remove tại root cách ly giữ hồ sơ, media và cơ sở dữ liệu. Chưa kiểm tra gỡ khỏi máy đang hoạt động với hook quản trị. |
| 12 | Không chạy trùng | PASS · tiến trình thứ hai thoát mã 73 trước khi mở repository, khởi chạy lại giao diện không thay PID. |

## Dữ liệu thật và dịch vụ ngoài

Đã sao lưu 22 tệp của workspace vào thư mục riêng dưới `data/backups/` và phục hồi thử bằng module lấy trực tiếp từ .deb. So sánh từng tệp và từng trường DB, chỉ thay phiên bản schema từ 2.1 sang 3.0. Cả 3 bài, 3 lịch và 7 mục media được giữ lại. Cơ sở dữ liệu nguồn không thay đổi.

Chrome 156 đã xuất PNG 1080 × 1080 với tiêu đề tiếng Việt. Fontconfig tìm thấy Noto Sans và DejaVu Sans hỗ trợ tiếng Việt. [Ảnh giao diện dịch vụ trong môi trường thử](images/desktop-services.png) dùng cấu hình Scheduler thử và hồ sơ tạm chưa cài CLI.

Trong môi trường phát triển, CLI 0.180.0-alpha.5 trả về xác thực ChatGPT và vượt kiểm tra tùy chọn `codex exec --help`. Dịch vụ thử có PATH riêng, không dựa vào CLI trong IDE. Không chạy job Codex thật, không bật dịch vụ Meta thật, không đăng Facebook, không kiểm thử kết nối Internet bên ngoài từ nút kiểm tra.

## Nghiệm thu còn lại

Trên Windows x64, chạy đủ 12 bước, kiểm tra Edge, shortcut, đăng nhập, nhập tác vụ trước đăng nhập nếu cần, UAC, trình gỡ và ACL. Trên máy Ubuntu thử riêng, cài bằng APT, kiểm tra menu GNOME, linger, logout, reboot, nâng cấp và gỡ bằng trình quản lý gói. Đối chiếu PID, lịch và hash dữ liệu sau mỗi lần. Mọi thử nghiệm AI thật hoặc đăng Facebook cần xác nhận riêng của chủ tài khoản.
