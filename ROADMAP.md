# Lộ trình AI Marketing Office V3

Ngày cập nhật: 2026-12-22 (Asia/Ho_Chi_Minh, +07:00). Chi tiết từng Phase ở [docs/MASTER-IMPLEMENTATION-STATUS.md](docs/MASTER-IMPLEMENTATION-STATUS.md).

## Trạng thái hiện tại

- **Phase 00 — PASS**: đã sao lưu dữ liệu, giữ lịch sử V1 và checkpoint V2.1.
- **Phase 01 — PASS**: checklist duyệt, validation, đồng bộ task, snapshot hash, cập nhật JSON nguyên tử, bảo vệ local API và hotline đã được xử lý.
- **Phase 02 — PARTIAL**: Codex CLI được phát hiện và xác minh đăng nhập ChatGPT; timeout và lọc môi trường đã có kiểm thử. Chưa chạy tác vụ AI thật.
- **Phase 03 — PARTIAL**: fanpage CRUD/import/export và brand memory có sẵn; catalog nhóm nội dung tùy chỉnh đã nối vào nhiệm vụ. Chưa có browser smoke test.
- **Phase 04 — PARTIAL**: mock-only Graph tests có; OAuth/Token Vault/live Graph chưa làm do chưa có Meta App/permissions/credentials.
- **Phase 05 — PARTIAL**: manual dry-run preflight có; publishing thật luôn tắt.
- **Phase 06 — PARTIAL**: lưu lịch, kiểm hash và manual dry-run có; không có worker tự chạy. AGENTS.md cấm chạy tự động nền trong cấu hình hiện tại.
- **Phase 07 — PARTIAL**: lập batch, tách theo page, dò trùng và lưu feedback đã có; sản xuất AI thật chưa chạy.
- **Phase 08 — PARTIAL**: Media Library và video script đã có; chưa có Template Engine render đủ loại poster.
- **Phase 09 — PARTIAL**: dashboard/analytics local hoạt động; số liệu Facebook thật chưa có. Chunk lớn nhất 508 kB minified sau khi giảm từ 1,13 MB.
- **Phase 10 — PARTIAL**: 12 backend tests, 14 V1 validator tests, lint và build đã chạy; browser E2E chưa có công cụ.

## Nguyên tắc mở rộng

1. Bắt đầu bằng một Fanpage và ba bài; không mở rộng chỉ dựa trên dữ liệu mẫu.
2. Task và bài mới là `draft`/chờ review; quyền duyệt cuối thuộc về người dùng.
3. Graph API, OAuth, publish thật và analytics thật chỉ mở sau khi có quyền Meta hợp lệ và xác nhận riêng.
4. Không dùng OpenAI API trả phí hoặc API key dự phòng; không đưa cookie/token vào AI hay Git.
5. Local-only, bind `127.0.0.1`; không bật worker nền hoặc triển khai Internet.

## Tiếp theo

- Hoàn thiện test output validation, queue và restart recovery cho Codex provider.
- Bổ sung browser test harness cục bộ nếu cần; công cụ hiện tại không cung cấp node_repl/Playwright.
- Giữ live publish và scheduler nền tắt cho tới khi người dùng cấu hình quyền và xác nhận riêng.
- Tách phần chunk 508 kB còn lại nếu performance đo thực tế cho thấy cần thiết.
