# Nâng cấp và chuyển dữ liệu AI Marketing Office

## Thư mục cần bảo vệ

| Thành phần | Windows | Ubuntu |
|---|---|---|
| Thư mục dữ liệu | `%LOCALAPPDATA%\AI Marketing Office` | `~/.local/share/ai-marketing-office` |
| Chương trình | `%LOCALAPPDATA%\Programs\AI Marketing Office` | `/opt/ai-marketing-office` |

Các đường dẫn dưới đây tính từ **thư mục dữ liệu**.

- `workspace/knowledge/` giữ bộ nhớ thương hiệu, danh mục và mẫu. `workspace/output/` lưu nội dung V1 và tài nguyên của từng run.
- `workspace/data/v2-db.json` giữ bài, phê duyệt, lịch, tác vụ, nhật ký và phản hồi. `workspace/data/uploads/` giữ media tải lên.
- `workspace/data/meta-connections.json` lưu kết nối có token được mã hóa AES-256-GCM. `meta.key` là khóa 32 byte dạng base64, tạo khi khởi động lần đầu. `settings.env` chứa cấu hình tại máy và có thể có bí mật Meta. Bảo vệ hai tệp này bằng quyền riêng của tài khoản. Lưu bản dự phòng của chúng ở kho an toàn riêng. Thiếu khóa cũ thì cần kết nối lại Meta.
- `backups/` chứa các thư mục `backup-…` cùng manifest SHA-256. Nội dung và media trong bản sao vẫn đọc được. Chỉ sử dụng bản sao từ nguồn đáng tin và giữ một bản trên ổ an toàn khác. Thư mục tạm của Codex, phiên đăng nhập, `control.key`, `meta.key` và `settings.env` không đi kèm bản sao.

## Chuyển từ bản chạy bằng mã nguồn

1. Ngừng tạo tác vụ, tạm dừng đăng, chờ hàng đợi kết thúc rồi dừng Backend cũ. Không chạy hệ thống cũ và mới cùng đăng cho một Page.
2. Nếu đã có bản sao mới tạo bằng `scripts/backup.mjs`, dùng thư mục `backup-…` có `manifest.json`. Nếu cần tạo bản mới, chạy một lần tại thư mục mã nguồn cũ bằng Node.js 22+, ví dụ `node scripts/backup.mjs --backup-dir ./data/desktop-export`. Giữ nguyên nguồn đến khi đối chiếu xong.
3. Cài bản desktop và mở lần đầu. Chọn **Quản lý dịch vụ** để xem đường dẫn bản sao. Sao chép **nguyên thư mục** `backup-…` vào `backups/` trong đường dẫn dữ liệu mới. Tránh tạo hai lớp thư mục trùng tên.
4. Bấm **Làm mới**, chọn đúng thời gian của bản sao, bấm **Phục hồi bản sao** và xác nhận. Dữ liệu của bản sao thay thế dữ liệu đang có, không trộn hai kho. Ứng dụng tạo bản sao trước khi đổi và khởi động lại với trạng thái tạm dừng đăng.
5. Đối chiếu số Fanpage, bài, media, phản hồi, lịch và các bài chưa rõ kết quả. Kiểm tra riêng các bài quá hạn. Chỉ bật đăng sau khi xác minh quyền và trạng thái thực tế trên Meta.

Nếu đã có kết nối Meta ở bản cũ, trước khi dùng lại hãy dừng dịch vụ, khôi phục đúng khóa cũ vào `meta.key` và nhập cấu hình tương ứng vào `settings.env`. Với bản nguồn, giá trị khóa cũ là giá trị base64 của `META_TOKEN_ENCRYPTION_KEY`. Tránh đặt khóa, token hoặc thông tin tài khoản vào Git hay nội dung giao cho AI. Không chép cả `.env`, `node_modules`, thư mục đăng nhập Codex hay sandbox cũ qua hệ điều hành khác.

## Nâng cấp bản desktop

**Ubuntu 3.0.1 lên 3.0.2** dùng [gói cập nhật](INSTALL-UBUNTU.md) trên cùng tài khoản, không cần gỡ bản cũ hoặc nhập lại hồ sơ. Phiên bản dữ liệu chung vẫn là 3.0. Danh sách đọc được cả chủ đề dạng chuỗi trong hồ sơ cũ và đối tượng có mã, nhãn. Mở danh sách không ghi lại tệp Fanpage. Sau khi lưu một hồ sơ, kiểm tra lại chủ đề, hotline và chân bài của hồ sơ đó.

1. Mở **Quản lý dịch vụ → Tạm dừng đăng bài**, chờ tác vụ kết thúc, chọn **Tạo bản sao** và sao chép bản đó ra ổ dự phòng. Kiểm tra đủ dung lượng cho dữ liệu đang dùng, bản sao và thư mục phục hồi tạm.
2. **Dừng hệ thống an toàn** và đóng giao diện. Cài đè bằng tệp mới cho cùng tài khoản. Trên Ubuntu có thể dùng `sudo apt install ./tên-gói-mới.deb`. Không xóa thư mục dữ liệu.
3. Mở lại ứng dụng. Khi đổi phiên bản hoặc nâng schema, chương trình chụp một bản sao trước khi ghi. Schema 2.0 và 2.1 được bổ sung trường còn thiếu và đổi thành 3.0. Schema lạ bị từ chối. Mẫu kiến thức chỉ được tạo khi còn thiếu.
4. Kiểm tra dữ liệu như khi chuyển máy. Bấm **Tiếp tục đăng bài** khi đã sẵn sàng. Thao tác này vẫn tuân thủ hai cờ cấu hình và quyền Meta.

## Khôi phục khi gặp sự cố

- Nếu mở được ứng dụng, dùng **Phục hồi bản sao**. Chương trình kiểm tra danh sách, kích thước và SHA-256 rồi dựng thư mục tạm trước khi đổi tên. Bản trước phục hồi còn trong `backups/` và thư mục `workspace.previous-…`. Các thư mục này có thể chiếm nhiều dung lượng.
- Nếu Backend không khởi động được, dừng dịch vụ và sao chép toàn bộ thư mục dữ liệu sang nơi an toàn. Đổi tên `workspace` bị lỗi để giữ lại, mở lại để khởi tạo kho sạch rồi phục hồi bản đã kiểm tra. Không xóa bản cũ. Nếu nguyên nhân là schema mới hơn phần mềm, dùng bản phần mềm tương thích.
- Khi quay về phiên bản cũ, dùng đúng bản sao được tạo trước lúc nâng cấp. Giữ khóa mã hóa tương ứng. Tác vụ AI bị gián đoạn cần người dùng xác nhận lại. Không đăng lại bài có kết quả chưa xác định trước khi đối soát.
