# Hướng dẫn cài đặt và vận hành

- Phát triển cục bộ trên Windows: xem [README.md](../README.md) và dùng Node.js/npm.
- Triển khai Ubuntu Server 24.04 LTS: xem [DEPLOYMENT-UBUNTU.md](DEPLOYMENT-UBUNTU.md).

Backend mặc định chỉ bind `127.0.0.1`. Cấu hình Nginx, HTTPS, systemd, backup và preflight scheduler trong tài liệu Ubuntu là mẫu chưa được cài lên máy chủ. Không mở dịch vụ ra Internet hoặc bật xuất bản Facebook nếu chủ dự án chưa yêu cầu.
