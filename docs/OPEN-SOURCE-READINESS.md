# SIWC và trạng thái repository

Ngày rà soát: 2026-12-24

## Quyết định hiện tại

- GitHub repository tiếp tục ở chế độ private.
- Không tạo `LICENSE` và không công khai source.
- FIX 02 dùng Codex App Server đi kèm Codex CLI chính thức, đăng nhập ChatGPT qua quy trình do OpenAI cung cấp. Đây không phải tích hợp SIWC trực tiếp.

## Điều kiện SIWC

Tài liệu SIWC hiện hành mô tả luồng cho ứng dụng open-source và locally hosted, bao gồm đăng ký client động. Trong các trang được rà soát, không tìm thấy yêu cầu rõ ràng rằng ứng dụng cá nhân chạy cục bộ phải công khai GitHub repository hoặc thêm một giấy phép open-source. Vì thế, private visibility và việc không có `LICENSE` không tự chúng chứng minh dự án bị loại.

Tuy vậy, tài liệu “Request a client ID” nói quyền truy cập hiện giới hạn cho một số đối tác thương mại và có waitlist. Chưa xác minh được dự án này có được phép dùng client/luồng SIWC trực tiếp hay không. Không tự tạo client ID, không triển khai SIWC, và không coi tài liệu open-source/local là phê duyệt cho ứng dụng này.

- [SIWC overview và luồng ứng dụng local](https://developers.openai.com/siwc/token-sharing-open-source)
- [Đăng nhập SIWC, dynamic registration và PKCE](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)
- [Request a client ID và giới hạn quyền truy cập](https://developers.openai.com/siwc/request-client-id)
- [Giới hạn preview của SIWC](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)

## Hệ quả kỹ thuật

- Tiếp tục dùng Codex App Server để đăng nhập ChatGPT trong app. Không đọc cookie/session trình duyệt và không lấy mật khẩu.
- Không tự chuyển sang OpenAI API trả phí.
- Tài liệu SIWC preview hiện nêu không hỗ trợ image generation. Poster Template Studio được ghi nhận là poster render từ template, không phải ảnh AI tạo sinh.
- Nếu sau này muốn dùng SIWC trực tiếp, cần xác nhận quyền truy cập/client với OpenAI trước khi xây thêm OAuth và quản lý token riêng.
