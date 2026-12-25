# Hướng dẫn sử dụng nội bộ

## Mở ứng dụng

Cài theo [hướng dẫn Windows 3.1.0](INSTALL-WINDOWS.md). Bấm biểu tượng **AI Marketing Office**, đợi màn hình kết nối chuyển sang **Tổng quan**. Lần đầu dùng bản desktop, tạo Fanpage hoặc [chuyển dữ liệu cũ](UPGRADE-GUIDE.md). Không cần mở Terminal hằng ngày.

Nếu phiên hết hạn sau 12 giờ, mở lại từ biểu tượng để nhận phiên mới. Khi không thể khởi động, màn hình kết nối hiển thị lỗi. Không truy cập bằng cách gõ trực tiếp địa chỉ localhost. Không mở cổng router cho ứng dụng.

## Quản lý dịch vụ

![Màn hình dịch vụ](images/desktop-services.png)

- **Backend** cho biết phiên bản, PID và tình trạng bận. Đóng cửa sổ vẫn cho phép nhiệm vụ đã xác nhận và Scheduler đang bật tiếp tục chạy. Sau khi máy tắt hoặc tiến trình bị lỗi, những job AI dở dang cần xác nhận lại.
- **Scheduler** hiển thị trạng thái worker. Dù worker chạy, mỗi bài vẫn cần duyệt, lịch hợp lệ, cấu hình xuất bản và kết nối Meta có quyền. **Tạm dừng đăng bài** chặn lần gửi mới, bao gồm đăng ngay. Yêu cầu đã gửi có thể hoàn tất. Trạng thái tạm dừng được giữ sau khi mở lại máy.
- **Tiếp tục đăng bài** áp dụng hai cờ đã cấu hình. **Khởi động lại dịch vụ** nạp lại cấu hình. **Dừng hệ thống an toàn** dừng Backend và Scheduler đến lần mở lại hoặc tự khởi động. Nếu dịch vụ bận, chờ tác vụ kết thúc trước khi sao lưu, phục hồi, dừng hay khởi động lại.
- **Internet** hiển thị trạng thái mạng của trình duyệt. Bấm **Kiểm tra qua Google** để gửi yêu cầu HTTPS tới `www.google.com/generate_204` mà không gửi nội dung hoặc token. Mạng chặn địa chỉ này có thể khiến kiểm tra không xác minh được. **Facebook** phản ánh trạng thái kết nối lưu trong máy. Để xác minh quyền hiện tại, vào **Cài đặt → Kết nối Meta**.
- **Codex CLI** cần được người dùng tự cài và đăng nhập ChatGPT lần đầu theo [hướng dẫn](CODEX-SETUP.md). Bấm **Làm mới** sau khi cấu hình. Nếu chưa sẵn sàng, dùng Prompt thủ công để tự thực hiện phần thủ công. Các chức năng thông thường vẫn dùng được khi chưa có AI. Phần mềm không tự cài, tự đăng nhập hoặc chuyển sang API tính phí.
- **Khởi động cùng Windows** mặc định tắt. Bật trong mục cùng tên nếu muốn Backend và Scheduler mở sau khi tài khoản hiện tại đăng nhập. Ứng dụng không lưu mật khẩu và không chạy dịch vụ trước đăng nhập.

## Fanpage và danh mục

### Thêm thủ công trên Windows 3.1.0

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
2. Codex CLI (ChatGPT) được chọn mặc định nếu health cho biết đã đăng nhập. Nếu chưa sẵn sàng, chọn Prompt thủ công. Tạo task chỉ tạo prompt và job chờ; người dùng bấm xác nhận để chạy provider.
3. Khi job hoàn tất, Backend yêu cầu `posts.json`, `activity.jsonl` hợp lệ và `review.md` trước khi đồng bộ vào Kho Content. Bài mới vẫn `draft`/`ready_for_review`, không tự phê duyệt.
4. Trong Kho Content, kiểm tra caption, nguồn, checklist và quyền media. Sửa caption/poster sẽ hủy approval hash cũ.
5. Bài đủ điều kiện có thể được người dùng phê duyệt trong V2. Lịch đơn hoặc hàng loạt chỉ chấp nhận bài `approved`, hash còn khớp và checklist đạt.

## Trung tâm Facebook

Mở **Trung tâm Facebook** từ menu. Tab **Tổng quan** hiển thị số tài khoản, Page, Page đủ task đăng và kết nối cần xác thực lại. **Tài khoản Facebook** cho phép thêm kết nối, xác minh lại hoặc ngắt riêng một tài khoản; khi một Page được nhiều tài khoản quản lý, Page chỉ hiện một lần và giữ từng grant riêng. **Fanpage** cho phép đồng bộ, liên kết hồ sơ nội bộ, mở Page trên Facebook và tạm dừng đăng riêng Page.

Ở **Thiết lập Meta**, nhập Meta App ID, App Secret trong trường bảo mật và Redirect URI đã cấu hình với Meta. App Secret được Backend lưu bằng DPAPI CurrentUser, không trả lại trình duyệt. Nếu trạng thái DPAPI báo không sẵn sàng, dừng tại đó; không sửa App Secret vào settings.env và không dùng scope LocalMachine. Xem [hướng dẫn Meta](META-FACEBOOK-SETUP.md) để biết callback HTTPS và quyền App.

### Soạn bài thủ công

1. Mở tab **Tạo bài viết**, chọn một hoặc nhiều Fanpage đã liên kết với Meta Page có task đăng.
2. Nhập caption chung; khi chọn nhiều Page, có thể nhập caption riêng từng Page. Thêm link nếu cần.
3. Chọn tối đa 10 ảnh trong Kho Media hoặc tải ảnh từ máy vào Kho Media. Ảnh vừa tải lên được đánh dấu needs_check; xác minh quyền sử dụng ở Kho Media trước khi phê duyệt.
4. Bấm **Lưu nháp** để lưu mà không gửi bài. **Đăng ngay** và **Lên lịch** đều mở hộp xác nhận cuối cùng; kết quả được lưu riêng cho từng Page.
5. Lịch dùng Asia/Ho_Chi_Minh (+07:00). Page thiếu quyền, token lỗi hoặc Page đang tạm dừng sẽ bị chặn riêng. Kết quả POST không xác định cần đối soát trên Meta; không bấm đăng lại mù.

Live publishing và Scheduler vẫn tắt mặc định. Không bật hai cờ vận hành cho tới khi chủ dự án cấu hình App/quyền và cho phép chạy live.

## Meta và xuất bản

Facebook Login mở bằng trình duyệt hệ thống. Ứng dụng cần callback HTTPS đã đăng ký và nối về Backend; hiện chưa có callback live được nghiệm thu. Không tự tạo tunnel hoặc public backend. Chế độ Page token chỉ chấp nhận token Page do Meta cấp chính thức, dùng cho test tích hợp và cần DPAPI CurrentUser hoạt động; không nhập mật khẩu hay cookie.

Các endpoint, quyền, lỗi token, giới hạn callback và trạng thái kiểm thử được ghi trong [thiết lập Meta](META-FACEBOOK-SETUP.md). Chưa có Facebook thật nào được kết nối hoặc bài thật nào được đăng trong FIX 01.
## Tạo poster

- Mở Kho Media và dùng Poster Template Studio để chọn một trong 10 bố cục cùng kích thước vuông, dọc, story hoặc ngang.
- Chọn hồ sơ local và topic để lấy màu đã xác minh, hotline đã xác minh, footer đúng scope. Logo không được chèn nếu chưa có file và quyền được xác nhận.
- Tạo preview; tải SVG hoặc PNG, hoặc lưu PNG trực tiếp vào Kho Media. Khi chọn bài trong form, PNG được gắn vào bài và hash duyệt cũ sẽ mất hiệu lực nếu bài đã duyệt.
- Asset mới mặc định `needs_check`. Mở thông tin asset để xác minh quyền sử dụng trước khi duyệt lại. PNG cần Chrome, Edge hoặc Chromium và font hỗ trợ tiếng Việt trên Windows.

## Lịch và Dashboard

- Lịch lọc được Fanpage, trạng thái duyệt V2 và trạng thái xuất bản; xem hôm nay/ngày mai, bài quá hạn và xung đột cùng Fanpage.
- Có thể kéo thả hoặc đổi giờ từng bài. “Lên lịch hàng loạt” xếp các bài đã chọn cách nhau tối thiểu 60 phút; Backend kiểm tra lại approval, hash và nội dung nguyên tử trước khi lưu.
- Dashboard tách số bài chờ duyệt/đã duyệt khỏi đã lên lịch, đã đăng, thất bại, quá hạn và chưa rõ kết quả.

## Sao lưu và phục hồi

Chọn **Quản lý dịch vụ → Tạo bản sao**. Kiểm tra thời điểm tạo và sao chép thư mục bản sao sang nơi an toàn. Muốn phục hồi, chọn bản sao theo thời gian Việt Nam và bấm **Phục hồi bản sao**. Hệ thống kiểm tra dữ liệu, lưu trạng thái hiện tại, đổi kho, khởi động lại và tạm dừng đăng bài. Xem [hướng dẫn nâng cấp](UPGRADE-GUIDE.md) để bảo vệ khóa và xử lý sự cố.

Bản chạy trực tiếp từ mã nguồn vẫn có thể mở bằng `node scripts/start-v2.mjs` và `http://127.0.0.1:5173`. Khu vực điều khiển dịch vụ chỉ có trong bản desktop.
