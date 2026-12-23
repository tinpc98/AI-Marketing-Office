# Checklist bảo mật hiện tại

## Đã có

- Backend bind `127.0.0.1`, reject Host/Origin ngoài loopback, tắt `x-powered-by` và thêm response headers.
- Upload giới hạn dung lượng, kiểm tra signature một số media type; HTML bị từ chối, SVG có script/external refs bị từ chối.
- Path traversal/symlink escape bị chặn cho sandbox và media.
- Codex provider dùng `shell:false`, allowlisted arguments, workspace-write sandbox, workspace mỗi job, environment whitelist, log redaction, timeout và cancellation.
- Không tự chạy job; queue chờ confirm; không ghi đè output run đã tồn tại.
- Bài không thể duyệt nếu checklist/nguồn/quyền media chưa đạt; hash approval bao gồm nội dung và byte media.
- Repository tuần tự hóa update trong một process, phát hiện revision cũ, giữ backup.

## Chưa có hoặc cần kiểm thử thêm

- Không có tài khoản/user authentication cho app; chỉ phù hợp một người dùng trên máy cục bộ đáng tin cậy.
- JSON mutex không bảo vệ nhiều process/host; không chạy nhiều backend instance.
- Meta OAuth/CSRF, AES-256-GCM TokenVault, Graph client, live publisher và scheduler worker có code; chỉ kiểm thử mock, chưa có Meta App/Page thật.
- `data/meta-connections.json` chứa ciphertext; encryption key phải được quản lý riêng, backup không chứa key. Khi restore cần giữ đúng key.
- OAuth callback yêu cầu HTTPS URI chính xác; không tạo tunnel hay public listener tự động.
- Publishing/Scheduler mặc định tắt; một Backend process duy nhất được phép ghi repository JSON. `unknown_outcome` không tự retry.
- Chưa có browser E2E, audit penetration test, fuzz upload hoặc kiểm tra toàn bộ MIME/decoder.
- Chưa đo memory/performance với kho media lớn; Vite cảnh báo bundle Ant Design lớn.

Không dùng báo cáo này thay cho đánh giá bảo mật độc lập trước khi mở ra mạng hoặc lưu credentials.
