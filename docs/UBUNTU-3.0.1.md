# Kiểm tra và sửa gói Ubuntu 3.0.1

Ngày 23/12/2026, Ubuntu 24.04.4 LTS amd64, dpkg-deb 1.22.6. [Hướng dẫn cài](INSTALL-UBUNTU.md) · [Gói đã kiểm thử](../release/ai-marketing-office_3.0.1_amd64.deb) · [SHA-256](../release/ai-marketing-office_3.0.1_amd64.deb.sha256).

## Đối chiếu tệp

| Tệp | Byte | SHA-256 |
|---|---:|---|
| 3.0.0 khi được kiểm thử trước đây | 38.047.416 | `1a7a881f89ca64fce63cfa69237c4f56c8d4fd73119bfa63b936df56892efd78` |
| 3.0.0 tại release khi nhận lỗi | 69.109.898 | `9196d10845ec4c0126c18453a1fc385a1b180551d54157311ea3bba89e222918` |
| **3.0.1 đã cài thử** | **38.047.458** | `fc6ad2fbad024b9448d82f62e622b4b18f1d65a444ad1dfe9aae9e4bb1d9bb3a` |

Bản 3.0.0 nguyên vẹn không còn trong workspace. Đối chiếu dựa vào nhật ký build lần trước, kết quả kiểm tra SHA-256 khi bàn giao và manifest cũ đã lưu ở `release/quarantine/SHA256SUMS.original`. Nhật ký ghi kích thước 38.047.416 byte và control archive 742 byte. Tệp lỗi vẫn khai báo kích thước control 742 byte và data 38.046.482 byte, phù hợp với kích thước ban đầu khi cộng các phần đầu của archive và mục debian-binary.

## Nguyên nhân

Tại đường dẫn gốc `release/ai-marketing-office_3.0.0_amd64.deb`, lệnh `file` trả về `data`, dpkg-deb báo sai định dạng và APT mô phỏng báo `Invalid archive signature` cùng lỗi thiếu `control.tar`. Sau khi xác minh, tệp đã được chuyển nguyên vẹn sang `release/quarantine/ai-marketing-office_3.0.0_amd64.deb.invalid` để tránh cài nhầm.

- Chữ ký archive đúng là `21 3c 61 72 63 68 3e 0a`. Tệp lỗi bắt đầu bằng `21 3c 61 72 63 68 3e 0d 0a`. Cả 300.578 dấu xuống dòng đều ở dạng CRLF.
- Có 15.672.432 ký tự thay thế Unicode U+FFFD, tức chuỗi byte `ef bf bd`. Ngay tại đầu dữ liệu nén Zstandard, `28 b5 2f fd` bị biến thành `28 ef bf bd 2f ef bf bd`. Chỉ đổi CRLF về LF không khôi phục được các byte đã mất.
- Tệp được tạo lúc 10:00:21 và có lần ghi cuối lúc 10:09:49, sau khi đã kiểm tra gói. Dấu vết xác nhận dữ liệu nhị phân đã trải qua xử lý văn bản sau đóng gói. Không có nhật ký đủ để quy cho trình soạn thảo, công cụ sao chép hay đường truyền cụ thể.

## Khắc phục

Dựng lại từ mã nguồn và lockfile trên Ubuntu bằng `npm run release:ubuntu`, sử dụng `dpkg-deb --root-owner-group -Zzstd -z10 --build`. Mã nghiệp vụ không thay đổi. Tệp được sao chép nhị phân, kiểm tra SHA-256 trước khi đổi tên, đặt chế độ chỉ đọc 0444 và kiểm tra lại ngay tại đích. Quy tắc Git đánh dấu DEB là tệp nhị phân. Kiểm tra lại SHA-256 tại máy nhận vẫn cần thiết vì chương trình khác có thể thay thế tệp.

## Kiểm thử đúng tệp release

Các lệnh sau đều sử dụng gói trong thư mục bàn giao. Chế độ `--fresh` bỏ qua gói mô phỏng phiên bản trước.

```bash
pkg=release/ai-marketing-office_3.0.1_amd64.deb
file "$pkg"
od -An -tx1 -N8 "$pkg"
dpkg-deb --info "$pkg"
dpkg-deb --contents "$pkg"
sha256sum "$pkg"
(cd release && sha256sum -c ai-marketing-office_3.0.1_amd64.deb.sha256)
apt-get -s install "./$pkg"
node scripts/desktop-smoke.mjs "$pkg" --fresh
```

- `file` nhận gói Debian 2.0. Đọc được đầy đủ 953 mục, gồm chương trình, React, Node Linux, biểu tượng, desktop entry và unit. Ba thành phần ar có kích thước hợp lệ, đọc đến đúng cuối tệp. Cả 40 tệp trong `BackEnd/src/` trùng từng byte với mã nguồn dự án.
- APT mô phỏng cài mới một gói 3.0.1. Dùng dpkg thật cài mới, cài lại và gỡ trong thư mục gốc tạm với HOME riêng trên Ubuntu. Giữ nguyên tệp DEB trong release làm đầu vào. Không dùng bản DEB sao chép hoặc gói giả.
- Đã chạy unit systemd của người dùng với đường dẫn đổi sang vùng thử. Backend trả về phiên bản 3.0.1. GIO mở desktop entry qua Chrome headless, hiển thị giao diện production và trang quản lý dịch vụ. Đã xác nhận tạo bản sao từ UI, kiểm tra phục hồi, khởi động lại và dừng an toàn. Scheduler được bật riêng trong hồ sơ thử, không kết nối Meta. Cả 100 tệp trong `data/`, `output/` và `knowledge/` của workspace giữ nguyên danh sách và SHA-256.
- **Giới hạn** — Chưa cài toàn hệ thống bằng sudo, chưa chạy hook quản trị trên máy đang dùng hoặc reboot. Không chạy AI thật và không đăng Facebook.

![Quản lý dịch vụ 3.0.1 trong phiên thử Ubuntu](images/ubuntu-services-3.0.1.png)

## Kết quả lệnh

Trích kết quả kiểm tra độc lập sau build, trạng thái dpkg và nhật ký kiểm thử. Danh sách tệp được rút gọn.

```text
2026-12-23T10:26:08+07:00
release/ai-marketing-office_3.0.1_amd64.deb: Debian binary package (format 2.0), with control.tar.zst, data compression zst
bytes=38047458 mode=444 modified=2026-12-23 10:26:03.502465660 +0700
 21 3c 61 72 63 68 3e 0a
fc6ad2fbad024b9448d82f62e622b4b18f1d65a444ad1dfe9aae9e4bb1d9bb3a  release/ai-marketing-office_3.0.1_amd64.deb
ai-marketing-office_3.0.1_amd64.deb: OK
AI-Marketing-Office-3.0.0-win-x64.exe: OK
ai-marketing-office_3.0.1_amd64.deb: OK
 new Debian package, version 2.0.
 size 38047458 bytes: control archive=744 bytes.
     427 bytes,     8 lines      control
     523 bytes,    16 lines   *  postinst             #!/bin/sh
     513 bytes,    15 lines   *  prerm                #!/bin/sh
 Package: ai-marketing-office
 Version: 3.0.1
 Architecture: amd64
 Section: utils
 Priority: optional
 Maintainer: AI Marketing Office <support@localhost.invalid>
 Depends: libc6 (>= 2.28), libstdc++6, libgcc-s1, systemd, libpam-systemd, fontconfig, fonts-noto-core, xdg-utils, zenity, x-www-browser | firefox | google-chrome-stable | chromium-browser
 Description: AI Marketing Office - local React UI, Node.js backend and scheduler
dpkg-deb --contents: 953 entries (excerpt)
-rw-r--r-- root/root      7416 2026-12-23 10:25 ./opt/ai-marketing-office/BackEnd/src/desktop.js
-rw-r--r-- root/root       600 2026-12-23 10:25 ./opt/ai-marketing-office/FrontEnd/dist/index.html
-rw-r--r-- root/root      5254 2026-12-23 10:25 ./opt/ai-marketing-office/desktop/launch.mjs
-rwxr-xr-x root/root 124721368 2026-12-23 10:25 ./opt/ai-marketing-office/node
-rw-r--r-- root/root       515 2026-12-23 10:25 ./usr/lib/systemd/user/ai-marketing-office.service
-rw-r--r-- root/root       293 2026-12-23 10:25 ./usr/share/applications/ai-marketing-office.desktop
ar member debian-binary 4 bytes
ar member control.tar.zst 744 bytes
ar member data.tar.zst 38046522 bytes

apt-get -s
The following NEW packages will be installed:
  ai-marketing-office
0 upgraded, 1 newly installed, 0 to remove and 117 not upgraded.
Inst ai-marketing-office (3.0.1 local-deb [amd64])
Conf ai-marketing-office (3.0.1 local-deb [amd64])

2026-12-23 10:26:23 startup archives install
2026-12-23 10:26:23 install ai-marketing-office:amd64 <none> 3.0.1
2026-12-23 10:26:23 status half-installed ai-marketing-office:amd64 3.0.1
2026-12-23 10:26:34 status unpacked ai-marketing-office:amd64 3.0.1
2026-12-23 10:26:34 configure ai-marketing-office:amd64 3.0.1 3.0.1
2026-12-23 10:26:34 status half-configured ai-marketing-office:amd64 3.0.1
2026-12-23 10:26:34 status installed ai-marketing-office:amd64 3.0.1

Verified release file: release/ai-marketing-office_3.0.1_amd64.deb fc6ad2fbad024b9448d82f62e622b4b18f1d65a444ad1dfe9aae9e4bb1d9bb3a
PASS dpkg install in isolated root and bundled runtime
Service version 3.0.1 PID 72676 Scheduler active true
PASS systemd user unit, scheduler, single instance, session checks, V2.1 migration and permissions
PASS gio launch, splash, production React in Chrome headless and background after close
PASS service controls and confirmed backup in React
PASS real Chromium PNG and Manual Antigravity dispatch (no remote AI or Meta)
PASS backup, restore, restart, persistent pause, crash recovery and safe stop
PASS isolated dpkg reinstall and remove, data preserved
Verified release file: release/ai-marketing-office_3.0.1_amd64.deb fc6ad2fbad024b9448d82f62e622b4b18f1d65a444ad1dfe9aae9e4bb1d9bb3a
```
