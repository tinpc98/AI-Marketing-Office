# Cài AI Marketing Office 3.0 trên Windows

**Trạng thái** — Đã tạo bộ cài NSIS x64 và kiểm tra tính toàn vẹn bằng 7-Zip trên Ubuntu. Chưa cài, chạy, nâng cấp, kiểm tra Task Scheduler hay gỡ trên máy Windows. Tệp chưa ký Authenticode.

## Cài và mở lần đầu

1. Dùng máy Windows 10/11 x64 có Edge hoặc Chrome và một tài khoản Windows thông thường. Chỉ dùng bộ cài từ nguồn tin cậy. Có thể đối chiếu SHA-256 với [SHA256SUMS](../release/SHA256SUMS) bằng `Get-FileHash` trong PowerShell.
2. Mở `release\AI-Marketing-Office-3.0.0-win-x64.exe`. Cài cho chính tài khoản sử dụng phần mềm. Không chạy toàn bộ ứng dụng bằng tài khoản quản trị khác.
3. Mở **AI Marketing Office** từ Desktop hoặc Start Menu. Chờ màn hình kết nối dịch vụ chuyển sang Tổng quan. Edge hoặc Chrome mở cửa sổ ứng dụng. Khi không tìm thấy hai trình duyệt này, trình duyệt mặc định sẽ mở trang cục bộ. Chức năng PNG cần Chrome, Edge hoặc Chromium.
4. Kiểm tra **Quản lý dịch vụ**. Lần đầu chưa có Fanpage. Tạo hồ sơ hoặc [chuyển dữ liệu V3](UPGRADE-GUIDE.md) trước khi giao việc.

Bộ cài có Node.js và React production. Không cần cài Node, npm, Vite hoặc IDE để vận hành. Đường dẫn chương trình là `%LOCALAPPDATA%\Programs\AI Marketing Office`. Dữ liệu riêng của tài khoản nằm ở `%LOCALAPPDATA%\AI Marketing Office`.

## Tự khởi động

Mặc định Windows khởi chạy dịch vụ khi tài khoản đăng nhập, qua mục `AIMarketingOffice` trong `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`. Có thể tắt trong **Settings → Apps → Startup**. Cửa sổ giao diện chỉ mở khi bấm biểu tượng.

Nếu cần chạy **ngay khi máy bật, trước đăng nhập**, thực hiện một lần trong Task Scheduler của Windows.

1. Mở **Task Scheduler → Import Task** với quyền cho phép tạo trigger khi khởi động.
2. Chọn tệp `AI Marketing Office - S-1-….xml` trong thư mục chương trình. Bộ cài tạo tệp theo SID của tài khoản hiện tại.
3. Giữ tên tác vụ mặc định và đúng tài khoản đã cài. Kiểm tra **At startup**, **Run whether user is logged on or not**, đối số `--background` và bỏ chọn **Run with highest privileges**. Xác nhận trực tiếp với Windows nếu hệ điều hành yêu cầu. Ứng dụng không thu hoặc lưu mật khẩu. Nếu chính sách máy không cho phép, dùng chế độ mặc định.
4. Kiểm tra **Last Run Result** sau lần khởi động tiếp theo. Nếu đã bật chế độ này, có thể tắt mục Startup khi đăng nhập. Hai lần mở không tạo thêm Backend vì tiến trình chiếm cổng trước khi đọc dữ liệu và bật Scheduler.

[Microsoft phân biệt hai trigger lúc bật máy và đăng nhập](https://learn.microsoft.com/en-us/powershell/module/scheduledtasks/new-scheduledtasktrigger). [Kiểu đăng nhập của tác vụ](https://learn.microsoft.com/en-us/windows/win32/api/taskschd/ne-taskschd-task_logon_type) ảnh hưởng đến truy cập mạng.

## Dừng, khởi động lại và gỡ

- Vào **Quản lý dịch vụ** để tạm dừng đăng, khởi động lại hoặc dừng an toàn. Bấm biểu tượng để chạy lại. Nếu Backend không mở, xem `startup.log` trong thư mục dữ liệu, kiểm tra cổng 39831 và quyền ghi của tài khoản.
- Trước khi gỡ, tạo bản sao và dừng an toàn. Nếu đã nhập tác vụ khi khởi động, xóa tác vụ đó trong Task Scheduler bằng tài khoản đã tạo. Bộ gỡ cũng thử bỏ tác vụ theo tên mặc định nếu có quyền.
- Chọn **Settings → Apps → Installed apps → AI Marketing Office → Uninstall** hoặc dùng mục gỡ trong Start Menu. Bộ gỡ xóa shortcut, mục Startup và tệp chương trình đã cài. Thư mục dữ liệu và khóa mã hóa của bạn được giữ lại.
