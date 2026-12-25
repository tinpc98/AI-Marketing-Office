# Facebook Planner Handoff POC (Windows)

POC cục bộ cho Chrome và Microsoft Edge. Extension đọc danh sách bài approved và hồ sơ Fanpage local từ Backend qua Chrome/Edge Native Messaging. Người dùng tự sao chép caption, tải poster, mở Meta Business Suite, chọn Page, tạo bài và hẹn giờ. Extension không thao tác Facebook DOM, không có Facebook host permission và không báo lịch Facebook đã xác nhận.

## Cài thử

1. Đảm bảo AI Marketing Office 3.1.6 đang chạy bằng tài khoản Windows hiện tại.
2. Mở PowerShell trong repo rồi chạy **.\browser-extension\install-native-host.ps1**. Script chỉ đăng ký Native Messaging cho HKCU của Chrome và Edge và sao chép ba module bridge vào **%LOCALAPPDATA%\AI Marketing Office\browser-extension-bridge**. Nếu cần, truyền tham số **-NodePath** tới node.exe của app.
3. Mở **chrome://extensions** hoặc **edge://extensions**, bật Developer mode, chọn **Load unpacked** và trỏ tới thư mục browser-extension.
4. Mở extension, xác nhận Backend hiển thị kết nối. Mỗi browser profile có nhãn và lựa chọn riêng; danh sách Fanpage chỉ là hồ sơ local, chưa xác minh quyền Facebook.
5. Chỉ bài approved cùng poster có rights_status = verified mới đủ điều kiện. Sao chép caption, chọn thời gian (+07:00), tải poster, rồi tự chọn đúng Page và hẹn giờ trong Meta Business Suite.

Gỡ đăng ký host bằng **.\browser-extension\remove-native-host.ps1**. Lệnh này giữ lại bridge files trong AppData. Muốn gỡ unpacked Extension, dùng trang Extensions của browser.

## Giới hạn POC

- Một C# shim nhỏ được biên dịch tại lúc cài để nhận Native Messaging frames và gọi Node runtime; nó kiểm tra Extension origin, còn đường dẫn Node/helper nằm trong config local cạnh shim. Không cần PowerShell hoặc CMD khi browser gọi host.
- Native host mở session app bằng one-use ticket/HMAC hiện có; cookie chỉ tồn tại trong tiến trình Node host và không được trả cho extension.
- Host chỉ có lệnh ping, catalog, prepare; mọi lệnh chỉ đọc app, không gọi route Meta và không ghi vào Backend.
- Poster giới hạn 512 KiB và chỉ PNG/JPEG/WebP có quyền sử dụng verified, để giữ response dưới giới hạn Native Messaging 1 MiB.
- Business Suite URL là https://business.facebook.com/; người dùng tự mở Planner. Không có callback/API xác nhận lịch Facebook trong POC.
- Extension local profile label không xác nhận tài khoản đang đăng nhập hay quyền trên Facebook.
- Chrome chính thức 137+ bỏ nạp extension qua cờ `--load-extension`; Chrome manual install cần dùng trang `chrome://extensions` và **Load unpacked**. Edge headless smoke đã chạy qua bridge; Chrome UI trong profile người dùng chưa kiểm thử.

## Nguồn chính thức

- Chrome Native Messaging: https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging
- Microsoft Edge Native Messaging: https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/native-messaging
- Meta Business Suite Planner: https://business-auth.facebook.com/business/learn/lessons/introduction-meta-business-suite?locale=en_GB