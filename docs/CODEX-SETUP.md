# Thiết lập Codex CLI

## Trạng thái trên máy triển khai

Ngày 22-12-2026, đã kiểm tra `codex --version`: `codex-cli 0.179.0`. `codex login status` trả về đăng nhập qua ChatGPT khi dùng `CODEX_HOME=%USERPROFILE%\.codex`. Backend provider cũng xác nhận `auth_method=chatgpt`. Không chạy `codex exec` hoặc tạo nội dung thật trong lần kiểm tra này.

Codex CLI có thể dùng ChatGPT sign-in hoặc API key; provider của dự án chỉ cho phép phương thức ChatGPT và chặn API key/không xác định. Tài liệu OpenAI mô tả Codex CLI là công cụ chạy cục bộ và hỗ trợ `codex exec` cho workflow lặp lại. Tham khảo [Codex CLI docs](https://developers.openai.com/codex/cli/) và [official repository](https://github.com/openai/codex).

## Kiểm tra thủ công trong PowerShell

```powershell
codex --version
$env:CODEX_HOME = Join-Path $env:USERPROFILE '.codex'
codex login status
Remove-Item Env:CODEX_HOME
```

Không gửi file hoặc nội dung thư mục `.codex` cho người khác. Không đưa token hay session data vào Git, output, log hoặc prompt.

## Provider trong ứng dụng

Provider dò binary native `codex.exe` qua PATH (không chạy shim `.cmd`), kiểm tra version và `codex login status`, chỉ cho chạy khi phản hồi ChatGPT rõ ràng. Tiến trình con nhận whitelist biến môi trường, dùng `--sandbox workspace-write`, workspace job riêng, timeout 20 phút và dừng process tree khi timeout/hủy.

`GET /api/providers` chỉ kiểm tra provider. Tạo task không chạy AI; người dùng phải chủ động xác nhận job. Giới hạn quota phụ thuộc tài khoản ChatGPT hiện tại; ứng dụng không thể biết trước hạn mức còn lại và không mua thêm credits.
