# Hướng dẫn triển khai desktop

AI Marketing Office 3.0.3 được triển khai cục bộ trên Windows 10/11 x64 bằng bộ cài per-user. Xem [hướng dẫn cài Windows](INSTALL-WINDOWS.md) và [báo cáo kiểm thử](TEST-REPORT.md).

Backend mặc định chỉ bind `127.0.0.1:39831`. EXE này không mở listener công khai, không triển khai backend ra Internet và không bật Facebook publishing/Scheduler. Nginx/HTTPS, systemd và Ubuntu trong `deploy/` hoặc `DEPLOYMENT-UBUNTU.md` là tài liệu/cấu hình lịch sử từ bản Linux cũ, không được kiểm thử hoặc phát hành trong 3.0.3.
