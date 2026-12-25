# Kết nối ChatGPT qua Codex trên Windows

AI Marketing Office dùng Codex CLI chính thức dưới tài khoản Windows hiện tại. CLI và phiên ChatGPT vẫn nằm trong hồ sơ Windows của người dùng, không được nhúng vào bộ cài.

## Kết nối trong giao diện

1. Mở **Quản lý dịch vụ**.
2. Bấm **Đăng nhập với ChatGPT**. App Server chính thức của Codex trả URL xác thực OpenAI; ứng dụng mở URL đó bằng trình duyệt mặc định.
3. Hoàn tất đăng nhập trên trang OpenAI. Ứng dụng nhận sự kiện đăng nhập hoàn thành và làm mới trạng thái.
4. Bấm **Kiểm tra model và hạn mức**, chọn model khả dụng rồi bấm **Lưu model**.

Đổi tài khoản sẽ yêu cầu xác nhận vì `account/logout` có thể ảnh hưởng những công cụ khác dùng cùng hồ sơ Codex. Đăng xuất và hủy đăng nhập gọi phương thức chính thức của App Server. Ứng dụng không đọc cookie, session trình duyệt hoặc mật khẩu.

## Yêu cầu cài đặt

Cài Codex CLI chính thức nếu mục Quản lý dịch vụ báo chưa tìm thấy CLI. Có thể cài qua hướng dẫn [Codex CLI](https://developers.openai.com/codex/cli); sau khi cài, đóng và mở lại ứng dụng để Backend đọc PATH mới. Cần dùng cùng tài khoản Windows mà ứng dụng desktop đang chạy.

CLI dùng trong lần rà soát: package npm chính thức `%APPDATA%\npm\node_modules\@openai\codex\bin\codex.js`, phiên bản `codex-cli 0.172.0`. PATH của IDE cũng có `0.179.0`; app ưu tiên package npm trong hồ sơ Windows. Schema của CLI 0.172.0 xác nhận các phương thức App Server `account/login/start`, `account/login/completed`, `account/login/cancel`, `account/updated`, `account/logout`, `model/list` và `account/rateLimits/read`.

## Hạn mức và model

Codex CLI dùng quyền ChatGPT của tài khoản hiện tại, không phải OpenAI API key. Mức sử dụng phụ thuộc gói/tài khoản và giới hạn hiện hành. Nếu app-server không trả dữ liệu hạn mức, giao diện nêu rõ và dẫn tới Usage trong ChatGPT; nó không chuyển sang API trả phí.

Model mặc định được lưu cục bộ trong `data/codex-provider-settings.json`; tệp chỉ lưu model slug và thời điểm cập nhật, không lưu token hoặc thông tin đăng nhập. Danh mục model có thể thay đổi theo tài khoản và thời điểm.

## Nhiệm vụ và quota

Job chạy qua Codex chỉ bắt đầu khi người dùng xác nhận chạy ngay hoặc đặt lịch một lần. Bảy vai trò được gọi tuần tự, qua các bước provider riêng; mỗi vai trò nhận tệp đầu vào trước đó và phải tạo đầu ra của chính nó. Vai trò bỏ qua, lỗi và revision request được ghi tách biệt. Poster PNG dùng Poster Template Studio cục bộ; đây không phải image generation.

Scheduler AI chạy trong Backend đang hoạt động theo giờ `Asia/Ho_Chi_Minh`. Nếu máy/Backend tắt khi đến lịch, không có bảo đảm chạy 24/7. Job bị gián đoạn khi khởi động lại không tự chạy lại để tránh trùng; người dùng phải xác nhận chạy lại.
