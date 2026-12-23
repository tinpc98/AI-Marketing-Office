# Hướng dẫn sử dụng nội bộ

## Mở ứng dụng

Cài theo [hướng dẫn Windows](INSTALL-WINDOWS.md) hoặc [hướng dẫn Ubuntu](INSTALL-UBUNTU.md). Bấm biểu tượng **AI Marketing Office**, đợi màn hình kết nối chuyển sang **Tổng quan**. Lần đầu dùng bản desktop, tạo Fanpage hoặc [chuyển dữ liệu cũ](UPGRADE-GUIDE.md). Không cần chạy lệnh trong Terminal hằng ngày.

Nếu phiên hết hạn sau 12 giờ, mở lại từ biểu tượng để nhận phiên mới. Khi không thể khởi động, màn hình kết nối hiển thị lỗi. Không truy cập bằng cách gõ trực tiếp địa chỉ localhost. Không mở cổng router cho ứng dụng.

## Quản lý dịch vụ

![Màn hình dịch vụ trong thử nghiệm Ubuntu](images/desktop-services.png)

- **Backend** cho biết phiên bản, PID và tình trạng bận. Đóng cửa sổ vẫn cho phép nhiệm vụ đã xác nhận và Scheduler đang bật tiếp tục chạy. Sau khi máy tắt hoặc tiến trình bị lỗi, những job AI dở dang cần xác nhận lại.
- **Scheduler** hiển thị trạng thái worker. Dù worker chạy, mỗi bài vẫn cần duyệt, lịch hợp lệ, cấu hình xuất bản và kết nối Meta có quyền. **Tạm dừng đăng bài** chặn lần gửi mới, bao gồm đăng ngay. Yêu cầu đã gửi có thể hoàn tất. Trạng thái tạm dừng được giữ sau khi mở lại máy.
- **Tiếp tục đăng bài** áp dụng hai cờ đã cấu hình. **Khởi động lại dịch vụ** nạp lại cấu hình. **Dừng hệ thống an toàn** dừng Backend và Scheduler đến lần mở lại hoặc tự khởi động. Nếu dịch vụ bận, chờ tác vụ kết thúc trước khi sao lưu, phục hồi, dừng hay khởi động lại.
- **Internet** hiển thị trạng thái mạng của trình duyệt. Bấm **Kiểm tra qua Google** để gửi yêu cầu HTTPS tới `www.google.com/generate_204` mà không gửi nội dung hoặc token. Mạng chặn địa chỉ này có thể khiến kiểm tra không xác minh được. **Facebook** phản ánh trạng thái kết nối lưu trong máy. Để xác minh quyền hiện tại, vào **Cài đặt → Kết nối Meta**.
- **Codex CLI** cần được người dùng tự cài và đăng nhập ChatGPT lần đầu theo [hướng dẫn](CODEX-SETUP.md). Bấm **Làm mới** sau khi cấu hình. Nếu chưa sẵn sàng, dùng Manual Antigravity để xuất prompt rồi tự thực hiện phần thủ công. Các chức năng thông thường vẫn dùng được khi chưa có AI. Phần mềm không tự cài, tự đăng nhập, chạy lại AI hay chuyển sang API tính phí.

## Fanpage và danh mục

### Thêm thủ công trên Ubuntu 3.0.2

1. Mở **Quản lý Fanpage → Thêm Fanpage**. Chỉ cần điền tên. ID nội bộ được đề xuất theo tên và thêm hậu tố khi trùng, ví dụ `Đà Nẵng` thành `da-nang`, rồi `da-nang-2`. Có thể sửa ID trước khi tạo.
2. Nếu có URL, dán đường dẫn trang như `facebook.com/ten.trang` hoặc `m.facebook.com/profile.php?id=123`. Phần mềm giữ ID số, bỏ tham số theo dõi và từ chối URL hoặc Page ID trùng. ID nội bộ dùng trong kho nội dung, Page ID do Facebook cung cấp.
3. Bấm **Tạo Fanpage**. Có thể lưu hồ sơ khi chưa có Facebook, hotline hoặc quy tắc nội dung. Chọn **Sửa** để bổ sung hotline đã xác nhận, chọn chủ đề đúng từ danh mục và mở tab **Quy tắc Content** để đặt giọng văn, chân bài và giới hạn hashtag. Lưu trước khi giao việc. Một hồ sơ trống chưa đủ thông tin để giao việc theo chủ đề.

### Nhập từ Facebook

1. Chọn **Quản lý Fanpage → Kết nối Facebook** để xem trạng thái lưu trên máy. Nếu thiếu cấu hình, xem [thiết lập Meta](META-FACEBOOK-SETUP.md). Chỉ khi bấm **Tiếp tục với Facebook** hoặc **Cấp quyền lại** mới bắt đầu OAuth.
2. Chọn các trang được phép quản lý trên Facebook. Sau khi trở về ứng dụng, chọn một hoặc nhiều dòng rồi bấm **Xác nhận nhập**. **Tải lại danh sách** kiểm tra quyền hiện tại. Trang đã có hồ sơ được đánh dấu và không thể nhập đè. Dùng **Cài đặt → Kết nối Meta / Facebook** để liên kết hồ sơ đã tạo thủ công nếu phù hợp.
3. Ứng dụng kiểm tra lại quyền và lưu tên, Page ID, URL và đường dẫn ảnh nếu có. URL của ảnh có thể hết hạn. Chọn **Sửa** để bổ sung dữ liệu thương hiệu. Nhập trang không bật đăng bài hoặc thay đổi lịch.

### Danh mục
- Vào Settings để thêm/sửa/ngừng dùng category chi tiết như tin bóng đá, khảo sát hoặc kiến thức hữu ích. Category không thay topic.
- Không xóa category đã được task/post sử dụng; chuyển sang inactive để ngăn chọn cho task mới mà vẫn giữ lịch sử.

## Tạo task và review

1. Chọn page, topic, nhóm nội dung tùy chọn, số lượng, thời gian và format.
2. Chọn Codex CLI (ChatGPT) nếu health cho biết đã đăng nhập ChatGPT. Tạo task chỉ tạo prompt và job chờ; người dùng bấm xác nhận để chạy provider.
3. Khi job hoàn tất, Backend yêu cầu `posts.json`, `activity.jsonl` hợp lệ và `review.md` trước khi đồng bộ vào Kho Content. Bài mới vẫn `draft`/`ready_for_review`, không tự phê duyệt.
4. Trong Kho Content, kiểm tra caption, nguồn, checklist và quyền media. Sửa caption/poster sẽ hủy approval hash cũ.
5. Bài đủ điều kiện có thể được người dùng phê duyệt trong V2. Lịch đơn hoặc hàng loạt chỉ chấp nhận bài `approved`, hash còn khớp và checklist đạt.

## Meta và xuất bản

Ở bản desktop, mở `settings.env` trong [thư mục dữ liệu](UPGRADE-GUIDE.md) bằng trình soạn thảo văn bản để cấu hình một lần. Nhập thông tin Meta App đã được phép dùng và HTTPS callback theo [hướng dẫn Meta](META-FACEBOOK-SETUP.md). Dịch vụ desktop chỉ nhận localhost. Chỉ chuyển tiếp riêng đường dẫn callback đã được bảo vệ khi có hạ tầng HTTPS phù hợp. Ứng dụng không tự thiết lập HTTPS công khai. Khóa token nằm riêng ở `meta.key`.

Sau khi kiểm tra quyền Page và được phép xuất bản, đặt `PUBLISHING_ENABLED=true` cho đăng ngay. Nếu muốn dùng lịch tự động, đặt thêm `SCHEDULER_ENABLED=true`. Lưu rồi vào **Quản lý dịch vụ → Khởi động lại dịch vụ**. Chỉ bật lại nút tiếp tục sau khi đã kiểm tra các lịch. Trở về `false` và khởi động lại nếu muốn tắt hẳn.

- Vào Cài đặt → Kết nối Meta để kiểm tra cấu hình, bắt đầu OAuth, xác minh token/quyền, liên kết Meta Page với hồ sơ local, đối chiếu thông tin Page hoặc ngắt kết nối.
- `PUBLISHING_ENABLED=false` và `SCHEDULER_ENABLED=false` mặc định. Chưa bật live publish cho tới khi chủ dự án cấu hình App/permissions và chọn rõ chế độ vận hành.
- Khi Publishing được bật, Kho Content hiện nút “Đăng ngay” cho bài đã duyệt. Hộp xác nhận gửi đúng một yêu cầu. Sau đăng, xem trạng thái, Facebook Post ID/lỗi và mở permalink nếu Meta trả về.
- Lịch chạy theo Asia/Ho_Chi_Minh (+07:00). Scheduler chỉ xét bài đến hạn mới sau khi backend khởi động; bài đã quá hạn khi restart cần được đổi lịch hoặc đăng bù có xác nhận. Timeout POST đưa bài về `unknown_outcome`; đối soát trên Meta trước khi thao tác lại.
- Scheduler chỉ tự retry tối đa một lần khi Meta xác định rate limit an toàn. Lỗi khác cần xử lý thủ công. Preflight service vẫn là dry-run riêng.

## Tạo poster

- Mở Kho Media và dùng Poster Template Studio để chọn một trong 10 bố cục cùng kích thước vuông, dọc, story hoặc ngang.
- Chọn hồ sơ local và topic để lấy màu đã xác minh, hotline đã xác minh, footer đúng scope. Logo không được chèn nếu chưa có file và quyền được xác nhận.
- Tạo preview; tải SVG hoặc PNG, hoặc lưu PNG trực tiếp vào Kho Media. Khi chọn bài trong form, PNG được gắn vào bài và hash duyệt cũ sẽ mất hiệu lực nếu bài đã duyệt.
- Asset mới mặc định `needs_check`. Mở thông tin asset để xác minh quyền sử dụng trước khi duyệt lại. PNG cần Chromium, Chrome hoặc Edge và font hỗ trợ tiếng Việt trên máy. Đã thử xuất PNG bằng Chrome headless trên Ubuntu.

## Lịch và Dashboard

- Lịch lọc được Fanpage, trạng thái duyệt V2 và trạng thái xuất bản; xem hôm nay/ngày mai, bài quá hạn và xung đột cùng Fanpage.
- Có thể kéo thả hoặc đổi giờ từng bài. “Lên lịch hàng loạt” xếp các bài đã chọn cách nhau tối thiểu 60 phút; Backend kiểm tra lại approval, hash và nội dung nguyên tử trước khi lưu.
- Dashboard tách số bài chờ duyệt/đã duyệt khỏi đã lên lịch, đã đăng, thất bại, quá hạn và chưa rõ kết quả.

## Sao lưu và phục hồi

Chọn **Quản lý dịch vụ → Tạo bản sao**. Kiểm tra thời điểm tạo và sao chép thư mục bản sao sang nơi an toàn. Muốn phục hồi, chọn bản sao theo thời gian Việt Nam và bấm **Phục hồi bản sao**. Hệ thống kiểm tra dữ liệu, lưu trạng thái hiện tại, đổi kho, khởi động lại và tạm dừng đăng bài. Xem [hướng dẫn nâng cấp](UPGRADE-GUIDE.md) để bảo vệ khóa và xử lý sự cố.

Bản chạy trực tiếp từ mã nguồn vẫn có thể mở bằng `node scripts/start-v2.mjs` và `http://127.0.0.1:5173`. Khu vực điều khiển dịch vụ chỉ có trong bản desktop.
