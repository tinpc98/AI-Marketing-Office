# Cài AI Marketing Office 3.1.6 trên Windows

## Windows 3.1.6 hiện đang cài

- EXE: `release/AI-Marketing-Office-3.1.6-win-x64.exe` (23,694,460 bytes), SHA-256 `9f1d0e0560d47b250e5e65825450333e2b6862b7edb3aaf5cf56b5d46a536b7d`.
- Đã cài sau khi backup `backup-20261224T060801Z-f72da0` được xác minh (15 tệp, manifest/hash PASS).
- `npm run test:desktop`: PASS. Chrome UI PASS: account ChatGPT còn kết nối, model `gpt-6.3-astra` lưu được, Trưởng phòng/Kho Content/Kho Media hiển thị campaign.
- Campaign Scheduler đã chạy đúng một job; không đăng Facebook. Facebook live vẫn BLOCKED do Meta.

## Windows 3.1.2 — lịch sử cài đặt

Đã build và cài đè bản 3.1.2 theo xác nhận của chủ dự án. EXE cục bộ là `release/AI-Marketing-Office-3.1.2-win-x64.exe` (23,681,530 byte), SHA-256 `ca9631f24bafa1fc02551918806bf165fe05ca63feda5d816e7c9192e5d1e04d`. Sidecar và `release/SHA256SUMS` đã xác minh.

Smoke test xác nhận Backend 3.1.2, shortcut Desktop/Start Menu trỏ tới launcher, Codex CLI 0.172.0 dùng ChatGPT, startup off và Scheduler/publishing off. Dữ liệu giữ nguyên theo backup đã xác minh. Bản cài unsigned; không phát hành ra Internet.

Các hướng dẫn bên dưới là lịch sử cài đặt 3.1.0; nguyên tắc giữ dữ liệu và đường dẫn profile vẫn áp dụng cho 3.1.2.

## Bộ cài

Bộ cài 3.1.0 đã được tạo cục bộ: `release/AI-Marketing-Office-3.1.0-win-x64.exe` (23,679,472 bytes), SHA-256 `301fa00d798b81ba8af3568af2088308614c3831e7d0bb7b5faddf4e7ec1fe99`. Đối chiếu `release/SHA256SUMS`. Artifact đã qua kiểm tra PE/kiến trúc và hash; chưa cài hoặc kiểm thử cài đè bản 3.0.3 đang vận hành. Đây là artifact local, không phải phát hành Internet.

Ứng dụng hỗ trợ Windows 10/11 x64, cài riêng cho user hiện tại. Build dùng bootstrap NSIS x86 và payload Node.js win-x64. Bộ cài chưa được ký Authenticode.

## Cài và mở

1. Xác minh SHA-256 của EXE bằng `Get-FileHash -Algorithm SHA256` và đối chiếu `release/SHA256SUMS`.
2. Chạy installer cho tài khoản Windows hiện tại. Không cần quyền Admin/UAC.
3. Mở AI Marketing Office từ Desktop hoặc Start Menu. Backend chỉ bind `127.0.0.1:39831`; không forward port hoặc mở ra Internet.
4. Dữ liệu ứng dụng ở `%LOCALAPPDATA%\AI Marketing Office`; chương trình ở `%LOCALAPPDATA%\Programs\AI Marketing Office`. Nâng cấp không đặt dữ liệu vào thư mục chương trình.
5. Xem [hướng dẫn sử dụng](USER-GUIDE.md) và [cấu hình Meta](META-FACEBOOK-SETUP.md). Live publishing và scheduler mặc định tắt.

## Dịch vụ nền và tự khởi động

Đóng cửa sổ trình duyệt không dừng Backend/Scheduler. Tùy chọn **Khởi động cùng Windows** mặc định tắt; khi bật, Backend bắt đầu sau khi user đăng nhập. Ứng dụng không lưu mật khẩu Windows và không chạy service trước khi user đăng nhập.

Dùng mục **Quản lý dịch vụ** để dừng, khởi động lại, sao lưu và phục hồi. Lịch đã lưu tồn tại qua restart; máy phải đang chạy và có mạng tại giờ lịch mới có thể gửi request Meta.

## Gỡ cài đặt

Uninstaller xóa chương trình, shortcut và mục autostart; dữ liệu, workspace, backup và credential trong profile được giữ lại. Sao lưu profile trước khi gỡ nếu cần chuyển máy. DPAPI CurrentUser credential chỉ giải mã được dưới cùng user/profile Windows.

## Build từ mã nguồn

Build 3.1.0 cần Windows x64, Node.js 22+, npm và NSIS 3.x. Chạy `npm run release`; script cài dependency theo từng `package-lock.json`, tải Node runtime có kiểm tra SHA-256 và tạo installer. Không sao chép `node_modules` từ hệ điều hành khác. Build không cần Python, 7-Zip, Chrome/Edge hoặc công cụ Ubuntu. Khi chạy ứng dụng, poster PNG cần Chrome, Edge hoặc Chromium headless.

Artifact được tạo cục bộ, không tự cài đè ứng dụng đang chạy, không ký số và không phát hành ra Internet. `npm run test:desktop` yêu cầu bản tương ứng đã cài; không chạy trên máy vận hành nếu chưa chủ động cho phép thay bản đang cài. Build EXE và smoke test source không tự chứng minh OAuth Facebook hoặc đăng bài thật.
