# Cài AI Marketing Office 3.0.2 trên Ubuntu 24.04 LTS

> **Tài liệu lịch sử:** Nội dung dưới đây chỉ áp dụng cho gói Linux 3.0.2 cũ. Release 3.0.3 tập trung Windows; không có Ubuntu package build/test/acceptance trong đợt này.

Dùng gói **3.0.2 amd64** cho Ubuntu Desktop. Tệp 3.0.0 trong lần bàn giao trước đã bị thay đổi sau khi đóng gói và được chuyển vào `release/quarantine/`. Không mở hoặc lưu lại tệp DEB dưới dạng văn bản. Khi chuyển sang máy khác, sao chép cả tệp DEB và tệp `.deb.sha256` đi kèm rồi kiểm tra tại máy đích.

## Cài mới hoặc nâng cấp từ 3.0.1

Nếu đang chạy 3.0.1, vào **Quản lý dịch vụ**, tạm dừng đăng bài, chờ tác vụ hoàn tất, tạo bản sao rồi chọn **Dừng hệ thống an toàn** và đóng cửa sổ. Giữ nguyên thư mục dữ liệu và cài đè bằng lệnh bên dưới. Nếu APT chỉ báo lỗi chữ ký của tệp 3.0.0 trước khi cài, có thể dùng ngay gói mới.

Mở Terminal tại thư mục `release/` chứa hai tệp. Lệnh dưới đây chỉ thực hiện cài đặt khi SHA-256 khớp.

```bash
sha256sum -c ai-marketing-office_3.0.2_amd64.deb.sha256 &&
sudo apt install ./ai-marketing-office_3.0.2_amd64.deb
```

Gói đúng có **38.058.922 byte** và SHA-256 `2a576200f840014d9105e0e44030a3034ff13f73a094b1c0eb1a6c30cde847ef`. Nếu kiểm tra thất bại, dừng cài đặt và lấy lại bản nhị phân nguyên vẹn. Xem [biên bản kiểm thử 3.0.2](UBUNTU-3.0.2.md) để đối chiếu.

APT có thể cần mạng để bổ sung các gói phụ thuộc, gồm font Noto, fontconfig và trình duyệt. Node.js đã đi kèm. Khi nâng cấp 3.0.1 trên cùng tài khoản, ứng dụng tự dùng lại dữ liệu và tạo thêm bản sao khi khởi động lần đầu. Nếu chuyển từ bản chạy bằng mã nguồn, cần [chuyển bản sao riêng](UPGRADE-GUIDE.md).

1. Từ **Hiển thị ứng dụng**, tìm **AI Marketing Office**. Có thể ghim biểu tượng vào thanh Dock. Để có thêm biểu tượng trên Desktop, sao chép `/usr/share/applications/ai-marketing-office.desktop` ra Desktop và chọn **Allow Launching** nếu môi trường hỗ trợ.
2. Mở lần đầu bằng tài khoản thường. Trình khởi động ghi dấu kích hoạt riêng của tài khoản, yêu cầu bật linger và khởi động dịch vụ người dùng. Cửa sổ dùng Chrome/Chromium nếu tìm thấy, hoặc mở qua trình duyệt mặc định.
3. Xem **Quản lý dịch vụ**. Kiểm tra font tiếng Việt, trình duyệt dùng cho PNG, Codex và Facebook. Dùng thử một poster tiếng Việt trong Kho hình ảnh. Firefox có thể mở giao diện, chức năng tạo PNG cần trình duyệt họ Chromium có quyền đọc tệp tạm.
4. Đóng cửa sổ rồi mở lại để kiểm tra PID Backend không đổi. Máy cần hoạt động và có mạng để thực hiện công việc trực tuyến.

Sau nâng cấp, kiểm tra phiên bản **3.0.2** trong **Quản lý dịch vụ**. Đối chiếu dữ liệu trước khi tiếp tục đăng bài. Mở **Quản lý Fanpage → Thêm Fanpage** để tạo bằng tên, hoặc xem [hướng dẫn nhập trang](USER-GUIDE.md) và [thiết lập Meta](META-FACEBOOK-SETUP.md).

## Dịch vụ nền

Chương trình do root sở hữu trong `/opt/ai-marketing-office`. Unit `/usr/lib/systemd/user/ai-marketing-office.service` chạy theo tài khoản người dùng, umask 0077. Backend sở hữu một Scheduler, dùng chung hàng đợi ghi JSON. Không bật thêm worker hoặc unit mẫu trong `deploy/systemd`. Dịch vụ tự phục hồi sau lỗi, có giới hạn khi lỗi liên tiếp và dừng bình thường khi chọn **Dừng hệ thống an toàn**.

[Linger của systemd](https://manpages.ubuntu.com/manpages/noble/man1/loginctl.1.html) cho phép khởi tạo trình quản lý dịch vụ của tài khoản lúc boot và giữ nó sau khi đăng xuất. Nếu máy từ chối, ứng dụng cảnh báo và dịch vụ chỉ tự chạy khi đăng nhập. Quản trị viên có thể bật một lần bằng `sudo loginctl enable-linger "$USER"` từ phiên của tài khoản sử dụng. Linger ảnh hưởng các dịch vụ khác của tài khoản. Không tắt tùy tiện khi gỡ.

Các lệnh chẩn đoán tùy chọn chạy bằng tài khoản đã mở ứng dụng.

```bash
systemctl --user status ai-marketing-office.service
journalctl --user -u ai-marketing-office.service -n 60 --no-pager
loginctl show-user "$USER" -p Linger
fc-list :lang=vi family
command -v google-chrome chromium chromium-browser
codex --version
codex login status
```

Nếu chương trình khác giữ cổng 39831, xác minh chương trình đó trước khi dừng. Nếu đã khắc phục lỗi lặp, chạy `systemctl --user reset-failed ai-marketing-office.service` rồi mở lại biểu tượng. Thiết kế dành cho một tài khoản vận hành tại một thời điểm trên máy.

## Gỡ

Sao lưu, chọn **Dừng hệ thống an toàn** rồi gỡ qua trình quản lý ứng dụng hoặc `sudo apt remove ai-marketing-office`. Dữ liệu, cấu hình, khóa và bản sao trong `~/.local/share/ai-marketing-office/` được giữ lại. Nếu đã sao chép biểu tượng ra Desktop, có thể xóa bản sao đó thủ công.
