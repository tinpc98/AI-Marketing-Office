# Thiết lập Codex CLI

## Bản desktop

Cài CLI theo [hướng dẫn Codex](https://developers.openai.com/codex/cli/) nếu muốn dùng. Người dùng tự đăng nhập bằng ChatGPT theo [hướng dẫn xác thực](https://developers.openai.com/codex/auth/). Ứng dụng không quản lý phiên tài khoản. Node đóng gói chỉ dùng cho ứng dụng. Nếu chọn cách cài qua npm, cần npm riêng. Không phụ thuộc vào đường dẫn extension trong IDE.

CLI cần có trong PATH của dịch vụ, chẳng hạn `~/.local/bin` của tài khoản Ubuntu. Windows hỗ trợ cả bản npm tại `%APPDATA%\npm`. Sau khi sửa PATH có thể cần đăng nhập lại phiên hệ điều hành. Mở **Quản lý dịch vụ → Làm mới**. Bản desktop kiểm tra phiên bản, phương thức đăng nhập và cờ cần thiết của [codex exec](https://developers.openai.com/codex/noninteractive/) qua `--help`. Khi không tương thích, chọn Manual Antigravity. Kiểm tra này chưa chứng minh thực thi một job hoàn chỉnh.

## Trạng thái kiểm tra trước khi đóng gói

Ngày 2026-12-23, `codex --version` trả về `codex-cli 0.179.0`; `codex login status` và backend health probe xác nhận đăng nhập ChatGPT. Một lần chạy thật đã được người dùng xác nhận qua job `JOB-20261223-001-882303f0` (task `MKT-20261223-001-882303f0`, run `run-20261223-001-882303f0`). Lệnh `codex exec` khởi chạy nhưng thoát mã 1 trước khi tạo thư mục run. CLI ghi `Access is denied` khi khởi tạo app-server và tạo alias tạm dưới `%CODEX_HOME%\tmp\arg0-windows`. Job được ghi nhận `failed` với `CODEX_EXIT_NONZERO`; không có nội dung được tạo hoặc đồng bộ. Không chạy lại vì phê duyệt chỉ cho phép đúng một lần.

Codex CLI hỗ trợ đăng nhập ChatGPT và API key; provider của dự án chỉ cho phép phương thức ChatGPT và chặn API key/không xác định. Tham khảo [Codex CLI docs](https://developers.openai.com/codex/cli/) và [official repository](https://github.com/openai/codex).

## Kiểm tra thủ công

PowerShell trên Windows:

```powershell
codex --version
$env:CODEX_HOME = Join-Path $env:USERPROFILE '.codex'
codex login status
Remove-Item Env:CODEX_HOME
```

Bash/Zsh trên Linux:

```bash
export CODEX_HOME="${CODEX_HOME:-$HOME/.codex}"
codex --version
codex login status
```

Không gửi file hoặc nội dung thư mục `.codex` cho người khác. Không đưa token hay session data vào Git, output, log hoặc prompt.

## Provider trong ứng dụng

Provider dò binary native `codex.exe` qua PATH trên Windows và `codex` qua PATH trên Linux; không gọi shim `.cmd` hoặc hardcode đường dẫn workspace. Tiến trình con nhận whitelist biến môi trường, dùng `--sandbox workspace-write`, workspace job riêng, timeout 20 phút và dừng process tree khi timeout/hủy. `GET /api/providers` chỉ kiểm tra provider. Tạo task không chạy AI; người dùng phải chủ động xác nhận job. Giới hạn quota phụ thuộc tài khoản ChatGPT hiện tại.

Lần chạy thật nêu trên cho thấy health probe thành công chưa đảm bảo CLI con có thể khởi động trong sandbox của môi trường phát triển Windows. Job được ghi lỗi tổng quát vì provider chưa phân loại lỗi quyền ở thời điểm đó; provider hiện ánh xạ lỗi tương tự thành `CODEX_ACCESS_DENIED` và hướng dẫn kiểm tra `CODEX_HOME` cùng `TEMP/TMP`. Việc này giúp chẩn đoán rõ hơn nhưng không sửa quyền trong môi trường phát triển. Không chuyển session/auth directory giữa các user hoặc commit vào Git.

## Windows và Linux

Provider dò `codex.exe` qua PATH trên Windows và binary `codex` qua PATH trên Linux; không gọi shim `.cmd` hoặc hardcode đường dẫn workspace. Trên Linux, provider giữ `HOME` và `CODEX_HOME` trong whitelist môi trường, đồng thời suy ra `HOME/.codex` khi thư mục đó tồn tại. systemd unit đặt PATH rõ ràng để tìm binary được cài toàn máy. Hướng dẫn service và account Ubuntu ở [DEPLOYMENT-UBUNTU.md](DEPLOYMENT-UBUNTU.md).

Thủ công trên Ubuntu:

```bash
codex --version
export CODEX_HOME="$HOME/.codex"
codex login status
```

Không chuyển session/auth directory giữa các user hoặc commit vào Git.
