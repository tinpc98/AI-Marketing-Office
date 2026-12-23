# Nâng cấp Fanpage trên Ubuntu 3.0.2

Ngày 23/12/2026 trên Ubuntu 24.04.4 LTS amd64. [Bộ cài](../release/ai-marketing-office_3.0.2_amd64.deb) · [SHA-256](../release/ai-marketing-office_3.0.2_amd64.deb.sha256) · [Cài hoặc nâng cấp](INSTALL-UBUNTU.md) · [Cấu hình Meta](META-FACEBOOK-SETUP.md).

## Lỗi đã tái hiện

Từ gói 3.0.1, mở **Quản lý Fanpage → Thêm Fanpage**, điền ID, tên rồi bấm **Tạo Fanpage** mà chưa mở tab quy tắc. Chrome hiển thị `Cannot read properties of undefined (reading 'includes')`. Ant Design chỉ trả về trường đã gắn vào biểu mẫu khi gọi `validateFields()`. Trường `footer_scope` ở tab chưa mở bị thiếu, trong khi mã giao diện gọi `.includes('all')` trước khi xử lý giá trị trống. Yêu cầu tạo chưa tới Backend.

Bản 3.0.2 tách biểu mẫu tạo nhanh khỏi phần sửa chi tiết. Form sửa đọc cả các tab chưa mở, kiểm tra mảng trước khi dùng, gửi các trường đã đổi. Backend cho phép tạo bằng tên, bỏ chủ đề mặc định, hỗ trợ hồ sơ cũ và giữ kiểm tra chủ đề khi giao việc. ID nội bộ có thể chỉnh trước khi tạo. Page ID Facebook được giữ dưới dạng chuỗi và đối chiếu với cả URL đã chuẩn hóa lẫn liên kết Meta.

![Tạo Fanpage bằng tên trên Ubuntu trong phiên Chrome cách ly](images/ubuntu-fanpage-3.0.2.png)

## Kiểm tra tệp trong release

| Kiểm tra | Kết quả |
|---|---|
| Tệp | `ai-marketing-office_3.0.2_amd64.deb`, 38.058.922 byte |
| SHA-256 | `2a576200f840014d9105e0e44030a3034ff13f73a094b1c0eb1a6c30cde847ef` |
| Magic bytes | `21 3c 61 72 63 68 3e 0a` |
| file và dpkg-deb --info | Debian binary package 2.0, ai-marketing-office 3.0.2, amd64, control.tar.zst |
| dpkg-deb --contents | Đọc đủ 957 mục, có React production, Backend, mã dùng chung, Node, desktop entry và systemd unit |
| apt-get -s | Nhận nâng cấp từ 3.0.1 lên 3.0.2, không gỡ gói khác |
| Bản cũ | Tệp 3.0.1 giữ nguyên SHA-256 `fc6ad2fbad024b9448d82f62e622b4b18f1d65a444ad1dfe9aae9e4bb1d9bb3a` |

## Phạm vi nghiệm thu

- **PASS** cho nâng cấp cách ly. `npm run test:desktop` cài gói 3.0.1 từ release vào cơ sở dpkg riêng, khởi tạo hồ sơ bằng mã 3.0.1, ghi dữ liệu thử rồi nâng cấp từ chính tệp 3.0.2 trong release. Đối chiếu từng byte của hồ sơ thương hiệu, cơ sở dữ liệu có nội dung và giờ đăng, media, cấu hình và khóa. Sau khi mở, kiểm tra tiếp bản sao tự động, nội dung và lịch. Xác minh SHA-256 gói trước và sau thử nghiệm.
- **PASS** cho thao tác trong Chrome headless trên Ubuntu. Mở ứng dụng bằng GIO, tạo bằng tên, kiểm tra ID `da-nang` và `da-nang-2`, URL di động có `profile.php?id=…`, cảnh báo khi nhập lại cùng ID ở URL số. Sửa hotline ở tab đầu và đổi nhóm hồ sơ cũ có chủ đề dạng chuỗi. Kiểm tra chân bài và dữ liệu ưu đãi cũ vẫn còn. Kiểm tra hướng dẫn khi chưa cấu hình Meta.
- **PASS** cho cài mới cách ly với `node scripts/desktop-smoke.mjs release/ai-marketing-office_3.0.2_amd64.deb --fresh`. Lần thử tự động đầu dùng sự kiện DOM và chưa chọn được chủ đề. Đã sửa thao tác kiểm thử để dùng chuột và bàn phím qua Chrome, chờ biểu mẫu hiển thị lựa chọn. Đã xác nhận cả trên giao diện lẫn API rằng chủ đề `technology`, nội dung chân bài, phạm vi `all` và hotline cùng được lưu. Gói cài đặt giữ nguyên SHA-256 qua hai lần thử.
- **PASS** cho dịch vụ trong môi trường thử. Dùng systemd user thật với unit riêng, HOME riêng và đổi cổng trong bản cài tạm để tránh cổng 39831 đang dùng. Kiểm tra Scheduler, chống tiến trình trùng, giữ dịch vụ sau khi đóng cửa sổ, sao lưu, phục hồi, khởi động lại, phục hồi sau lỗi, dừng an toàn và gỡ cách ly. Không sửa tệp DEB khi đổi cổng thử nghiệm.
- **PASS** cho ESLint, TypeScript, Vite và 58/58 bài kiểm thử tự động. Vite vẫn cảnh báo một tệp JS sau khi nén gọn lớn hơn 500 kB. Các kiểm thử API bao gồm phân trang, quyền đọc tách khỏi đăng, từ chối ID không được cấp quyền, chọn nhiều trang, trùng hồ sơ thủ công, thu hồi quyền và hoàn tác khi lưu liên kết thất bại.
- **PARTIAL** cho Meta. Đã dùng phản hồi Graph thay thế chỉ trong mã kiểm thử. Chưa cấp quyền trên tài khoản thật, chưa xác minh callback HTTPS thực tế hoặc nhập trang từ Meta thật. Không có trang mẫu trong phần kết nối của ứng dụng. Chưa đăng bài.
- **PARTIAL** cho cài toàn máy. Không chạy sudo apt install, hook quản trị hoặc reboot máy đang vận hành. Tài khoản hiện tại vẫn chạy gói 3.0.1. Đã đối chiếu 18 tệp trong kho vận hành và 100 tệp dữ liệu, kiến thức, kết quả của dự án với danh sách SHA-256 trước khi làm việc. Không đọc khóa hay thông tin đăng nhập của người dùng.
