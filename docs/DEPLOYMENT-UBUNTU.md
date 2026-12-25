# Triển khai AI Marketing Office trên Ubuntu Server 24.04 LTS

> **Tài liệu lịch sử:** Bộ cấu hình dưới đây thuộc nhánh hướng dẫn Ubuntu cũ. Release desktop 3.0.3 chỉ build/test Windows x64; không cài systemd/Nginx, không cấu hình HTTPS và không deploy ra Internet trong đợt hiện tại.

## Phạm vi và trạng thái

Đây là hướng dẫn và bộ cấu hình mẫu; phiên làm việc hiện tại chưa có Ubuntu/WSL hoặc Chromium để chạy kiểm thử Linux. Chưa cài Nginx, tạo systemd unit, bật firewall, cấp chứng chỉ hay triển khai ra Internet. Chỉ thực hiện các bước mở cổng và kích hoạt service sau khi chủ dự án yêu cầu. Ứng dụng hiện chưa có lớp đăng nhập người dùng; HTTPS và allowlist Host/Origin không thay thế authentication. Không public app lên Internet khi chưa bổ sung lớp truy cập phù hợp.

Các file systemd dùng thư mục cài mẫu `/opt/ai-marketing-office`. Nếu chọn đường dẫn khác, sửa `WorkingDirectory`, `ExecStart`, `WORKSPACE_ROOT`, `ReadWritePaths` và file Nginx cùng nhau. Các đường dẫn runtime cho database và backup được cấu hình qua biến môi trường.

## Yêu cầu

- Ubuntu Server 24.04 LTS, systemd và quyền quản trị khi cài package/service.
- Node.js 22 trở lên cùng npm. Dùng bản Node.js LTS được hỗ trợ từ [trang tải Node.js chính thức](https://nodejs.org/en/download); kiểm tra `node --version` và `npm --version`.
- Nginx chỉ làm reverse proxy/static frontend khi giai đoạn triển khai được duyệt.
- Một user hệ thống riêng `aimo`, không chạy Backend hoặc Chromium bằng root.

## Cài mã nguồn và dependency

Đưa source code vào thư mục cài đã chọn bằng quy trình nội bộ của dự án. Không sao chép `node_modules`, `FrontEnd/dist` hoặc executable Windows sang Ubuntu. Tại root của repository, chạy:

```bash
npm ci --prefix BackEnd
npm ci --prefix FrontEnd
npm run build
npm test
npm run lint
```

Hai package có `package-lock.json` riêng. `npm ci` trên Ubuntu cài lại dependency theo lockfile và platform của Ubuntu.

## User, thư mục và quyền

Ví dụ dưới đây dùng thư mục mẫu trong service unit:

```bash
sudo useradd --system --home-dir /var/lib/ai-marketing-office --create-home --shell /usr/sbin/nologin aimo
sudo install -d -o aimo -g aimo -m 0750 /var/lib/ai-marketing-office/data
sudo install -d -o aimo -g aimo -m 0750 /var/backups/ai-marketing-office
sudo install -d -o aimo -g aimo -m 0750 /opt/ai-marketing-office/output
sudo chown -R aimo:aimo /opt/ai-marketing-office/knowledge /opt/ai-marketing-office/output
```

`data/v2-db.json`, uploaded assets và Codex home đặt trong `/var/lib/ai-marketing-office`. Run V1 và file cấu hình danh mục được Backend cập nhật nằm trong workspace; service unit chỉ cấp quyền ghi cho các thư mục cần thiết. Không cấp quyền ghi toàn repository.

## Font chữ tiếng Việt và PNG

SVG dùng font stack `Noto Sans, Arial, sans-serif`. Cài font fallback Unicode trên Ubuntu, sau đó kiểm tra Fontconfig:

```bash
sudo apt update
sudo apt install -y fonts-noto-core fonts-noto-ui-core fonts-noto-cjk fonts-noto-color-emoji fonts-liberation2
sudo fc-cache -f
fc-match "Noto Sans"
fc-list :lang=vi | head
```

Các gói Noto có trong kho Ubuntu 24.04 ([fonts-noto-core](https://packages.ubuntu.com/noble/fonts-noto-core), [fonts-noto-cjk](https://packages.ubuntu.com/noble/fonts-noto-cjk)).

PNG được tạo qua Chromium/Chrome headless đã cài trên **máy Backend**; không cài thêm dependency browser vào npm project. Với Chromium từ Snap, lệnh cài hiện hành là `sudo snap install chromium` ([Snapcraft Chromium](https://snapcraft.io/chromium)). Sau cài đặt, xác định executable bằng `command -v chromium` hoặc `command -v chromium-browser`, rồi đặt `CHROME_BIN` trong `/etc/ai-marketing-office/aimo.env` cho đúng đường dẫn thực tế. Thử endpoint render, lưu PNG vào Media Library và kiểm tra chữ tiếng Việt trên chính máy đích trước khi bật người dùng. Hiện chưa có PNG render thực nghiệm trên Ubuntu trong báo cáo.

Renderer chạy dưới user không phải root và giữ sandbox Chromium mặc định. Không bật `CHROME_NO_SANDBOX=1` như cách sửa lỗi chung. Render chỉ nhận SVG do template engine tạo, chặn script/ảnh/URL ngoài và trả PNG. Nút lưu poster ghi file PNG vào `data/uploads/` với quyền hạn chế, sau đó thêm metadata vào Kho Media; quyền dùng asset bắt đầu ở `needs_check`.

## Múi giờ

Đặt timezone hệ điều hành và service nhất quán:

```bash
sudo timedatectl set-timezone Asia/Ho_Chi_Minh
timedatectl
```

Các systemd unit cũng đặt `TZ=Asia/Ho_Chi_Minh`. Lịch nội dung lưu offset `+07:00`; timestamp nhật ký kỹ thuật có thể lưu ISO UTC (`Z`) để xác định thời điểm tuyệt đối. Validator và pipeline tiếp tục dùng Asia/Ho_Chi_Minh cho lịch marketing.

## Biến môi trường và Codex CLI

Tạo file cấu hình từ mẫu:

```bash
sudo install -d -m 0750 -o root -g aimo /etc/ai-marketing-office
sudo install -m 0640 -o root -g aimo deploy/aimo.env.example /etc/ai-marketing-office/aimo.env
```

Sửa `APP_ALLOWED_HOSTS` và `APP_ALLOWED_ORIGINS` thành hostname/origin HTTPS thực tế đã được chủ dự án duyệt. Đây là allowlist chính xác, không hỗ trợ wildcard. Backend vẫn bind `127.0.0.1`; Nginx proxy chạy cùng máy. Để chạy local-only, bỏ trống hai biến này và giữ mặc định localhost.

Codex CLI là tùy chọn. Provider tìm binary native `codex` trong `PATH` trên Linux và `codex.exe` trong `PATH` trên Windows, đồng thời lấy `CODEX_HOME` từ `HOME/.codex` nếu tồn tại. Cài theo [Codex CLI docs](https://developers.openai.com/codex/cli/), rồi thiết lập và xác thực account service bằng quy trình được chủ dự án chấp thuận. Không đưa token/session vào `.env`, repository, log hoặc backup. Không sao chép Codex auth giữa user/service account; nếu không có ChatGPT auth hợp lệ, giữ provider Manual Antigravity.

Meta Adapter yêu cầu HTTPS redirect URI chính xác, Meta App ID/Secret và khóa mã hóa base64 32 byte. Tạo key trên host bằng `openssl rand -base64 32`; lưu riêng trong file environment có quyền `0640`, không trong Git hay backup. `data/meta-connections.json` chỉ giữ ciphertext; khi restore cần cung cấp đúng encryption key qua secret store riêng. Không bật Meta hoặc live publishing nếu chưa có app review, quyền Page và sự đồng ý vận hành của chủ dự án.

## systemd: Backend, scheduler, preflight và backup

Các unit mẫu ở `deploy/systemd/` dùng service user `aimo`. Kiểm tra lại Node path từ `command -v node` và đường dẫn cài trước khi cài unit:

```bash
sudo install -m 0644 deploy/systemd/ai-marketing-office-backend.service /etc/systemd/system/
sudo install -m 0644 deploy/systemd/ai-marketing-office-preflight.service /etc/systemd/system/
sudo install -m 0644 deploy/systemd/ai-marketing-office-backup.service /etc/systemd/system/
sudo install -m 0644 deploy/systemd/ai-marketing-office-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
```

Backend và Scheduler Worker chạy trong cùng Node process. `Restart=on-failure` tự khởi động lại process sau lỗi; `WantedBy=multi-user.target` cho phép service tự chạy sau khi máy khởi động. Worker chỉ hoạt động khi cả `PUBLISHING_ENABLED=true` và `SCHEDULER_ENABLED=true`; cả hai mặc định false. Preflight service dưới đây vẫn chỉ đọc/dry-run. Các lệnh kích hoạt service chỉ dùng khi chủ dự án đã duyệt triển khai:

```bash
sudo systemctl enable --now ai-marketing-office-backend.service
sudo systemctl enable --now ai-marketing-office-preflight.service
sudo systemctl enable --now ai-marketing-office-backup.timer
```

Preflight chạy mỗi phút, chỉ đọc state và ghi summary vào journal. Nó luôn giữ `mode=dry_run`, `live_publish_enabled=false`, `background_scheduler_enabled=false`, `published_count=0`, `network_requests=0`; không đăng bài, không gọi Meta và không chạy Codex.

Khi worker live được chủ dự án cấu hình sau này, mỗi bài vẫn cần approval hash hiện hành, review checklist đạt, active local Page, Meta Page task `CREATE_CONTENT`/`MANAGE` và Page token hợp lệ. Lúc startup bài quá hạn chuyển `overdue`, job đang `publishing` chuyển `unknown_outcome`; không tự phát lại bài bị lỡ. Chỉ lỗi rate-limit đã nhận rõ mới có tối đa một retry trong cùng runtime. Không chạy hai Backend instance cùng ghi file JSON.

Xem trạng thái và log:

```bash
systemctl status ai-marketing-office-backend.service
systemctl status ai-marketing-office-preflight.service
systemctl list-timers ai-marketing-office-backup.timer
journalctl -u ai-marketing-office-backend.service -n 100 --no-pager
journalctl -u ai-marketing-office-preflight.service -n 100 --no-pager
```

## Backup và restore

`npm run backup` tạo snapshot có manifest SHA-256 cho database, upload, ciphertext Meta connection, hồ sơ fanpage, topic/category catalogs và `output/`. Mặc định snapshot ở `data/backups/`; service timer dùng `/var/backups/ai-marketing-office`, giữ 30 bản gần nhất. File backup được tạo với quyền hạn chế theo user service. Encryption key Meta không được backup cùng ciphertext; phải giữ key riêng an toàn.

Chạy backup thủ công:

```bash
sudo -u aimo /usr/bin/node /opt/ai-marketing-office/scripts/backup.mjs \
  --root /opt/ai-marketing-office \
  --data-dir /var/lib/ai-marketing-office/data \
  --backup-dir /var/backups/ai-marketing-office \
  --keep 30
```

Restore yêu cầu dừng dịch vụ và cờ xác nhận rõ ràng. Script kiểm tra manifest/hash, tạo thêm snapshot dữ liệu hiện tại, rồi thay các path quản lý bằng nội dung bản backup:

```bash
sudo systemctl stop ai-marketing-office-preflight.service ai-marketing-office-backend.service
sudo -u aimo /usr/bin/node /opt/ai-marketing-office/scripts/restore.mjs \
  --root /opt/ai-marketing-office \
  --data-dir /var/lib/ai-marketing-office/data \
  --source /var/backups/ai-marketing-office/backup-<id> \
  --backup-dir /var/backups/ai-marketing-office \
  --confirm-restore
sudo systemctl start ai-marketing-office-backend.service ai-marketing-office-preflight.service
```

Lưu một bản backup mã hóa riêng ngoài máy chủ trước các thay đổi lớn; kiểm tra restore trên môi trường thử nghiệm định kỳ.

## Nginx và HTTPS

`deploy/nginx/ai-marketing-office.conf.example` phục vụ `FrontEnd/dist`, proxy `/api/` tới `127.0.0.1:3001`, redirect HTTP sang HTTPS, và giới hạn upload 26 MB. Thay `marketing.example.com` cùng đường dẫn chứng chỉ bằng domain/certificate được quản trị viên duyệt. Lấy certificate bằng quy trình TLS của tổ chức rồi kiểm tra trước khi reload:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

Nginx giữ nguyên `Host` và chuyển `Origin` của browser; backend chỉ chấp nhận domain/origin khớp allowlist. Không mở port 3001 ra mạng. [Nginx proxy module docs](https://nginx.org/en/docs/http/ngx_http_proxy_module.html).

## Kiểm tra sau triển khai được duyệt

```bash
curl -fsS http://127.0.0.1:3001/api/health
curl -fsS https://marketing.example.com/api/publication/status
```

Không coi kiểm tra trên Windows là kiểm thử Ubuntu. Lần kiểm thử Linux cần chạy `npm ci`, `npm test`, `npm run lint`, `npm run build`, thử SVG→PNG với Chromium/font trên Ubuntu 24.04, kiểm tra systemd restart sau reboot thử nghiệm và diễn tập restore; chưa thực hiện được trong phiên này vì WSL không có distro cài đặt.
