# AI Marketing Office

| Tệp | Mức kiểm thử |
|---|---|
| [Windows x64](AI-Marketing-Office-3.0.0-win-x64.exe) | Build NSIS và kiểm tra 7-Zip thành công. Chưa chạy trên Windows, chưa ký mã. |
| [Ubuntu amd64 3.0.2](ai-marketing-office_3.0.2_amd64.deb) | Đã thử dpkg cách ly, systemd user và Chrome headless trên Ubuntu 24.04.4. Chưa cài toàn hệ thống, chưa reboot. |

**Ubuntu 3.0.2** hỗ trợ thêm Fanpage chỉ bằng tên và nhập các trang được cấp quyền. Đã thử nâng cấp từ 3.0.1 trong thư mục cách ly, chưa kết nối Meta thật. Bản 3.0.0 bị hỏng đã được cách ly. Trong thư mục này, chạy `sha256sum -c ai-marketing-office_3.0.2_amd64.deb.sha256`. Chỉ cài gói 3.0.2 khi kết quả là OK. Giữ gói 3.0.1 và tệp SHA-256 cũ để đối chiếu. Xem [báo cáo sửa lỗi](../docs/UBUNTU-3.0.2.md).

Kiểm tra [SHA-256](SHA256SUMS) trước khi cài. Xem [hướng dẫn Windows](../docs/INSTALL-WINDOWS.md), [hướng dẫn Ubuntu](../docs/INSTALL-UBUNTU.md), [chuyển dữ liệu](../docs/UPGRADE-GUIDE.md) và [biên bản nghiệm thu](../docs/DESKTOP-ACCEPTANCE.md).

Bộ cài không mang theo hồ sơ hay nội dung cá nhân. Cả xuất bản và Scheduler đều tắt mặc định.
