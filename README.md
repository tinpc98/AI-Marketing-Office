# AI Marketing Office V3 — Phòng Marketing AI cục bộ

AI Marketing Office kế thừa pipeline bản nháp V1 và website quản lý V2.1. Dự án hỗ trợ phát triển cục bộ trên Windows và có hướng dẫn triển khai Ubuntu Server 24.04 LTS. Backend mặc định chỉ bind `127.0.0.1`; Meta OAuth/Graph/Publishing có implementation và mock tests nhưng chưa kết nối Page thật, live publishing/scheduler mặc định tắt. Không dùng OpenAI API trả phí; Codex CLI chỉ được chọn khi xác minh đăng nhập ChatGPT, Manual Antigravity vẫn là đường dự phòng.

## Dùng như phần mềm desktop

Mở [thư mục release](release/README.md) và chọn gói cho hệ điều hành. Sau khi cài, mở **AI Marketing Office** từ biểu tượng ứng dụng. Node.js được đóng gói cùng Backend. React dùng bản production. Người dùng không cần mở IDE, Vite hay Terminal hằng ngày.

| Nền tảng | Bộ cài | Kết quả |
|---|---|---|
| Windows x64 | [EXE](release/AI-Marketing-Office-3.0.0-win-x64.exe) · [Cài Windows](docs/INSTALL-WINDOWS.md) | Đã build và kiểm tra gói, chưa chạy Windows. Chưa ký mã. |
| Ubuntu 24.04 amd64 | [DEB 3.0.2](release/ai-marketing-office_3.0.2_amd64.deb) · [Cài Ubuntu](docs/INSTALL-UBUNTU.md) | [Đã thử gói 3.0.2](docs/UBUNTU-3.0.2.md) bằng dpkg cách ly, systemd user và Chrome headless trên Ubuntu 24.04.4. Chưa nghiệm thu cài toàn máy và reboot. |

**Ubuntu 3.0.2** sửa lỗi tạo Fanpage khi chưa mở tab Quy tắc Content. Trong **Quản lý Fanpage**, chọn **Thêm Fanpage** và nhập tên hoặc dùng **Kết nối Facebook** để chọn nhiều trang sau khi cấp quyền. Có thể bổ sung hotline, chủ đề và chân bài sau. [Cấu hình Meta](docs/META-FACEBOOK-SETUP.md). Nâng cấp từ bản desktop 3.0.1 giữ kho dữ liệu cùng tài khoản.

**Đã dùng V3 từ mã nguồn?** Bản cài bắt đầu với kho riêng. [Chuyển bản sao cũ](docs/UPGRADE-GUIDE.md) trước khi tạo nội dung mới. Bộ cài không chứa dữ liệu vận hành hoặc thông tin đăng nhập.

- [Cách dùng, dừng đăng và sao lưu](docs/USER-GUIDE.md) · [Nghiệm thu 12 tiêu chí](docs/DESKTOP-ACCEPTANCE.md) · [Mã kiểm tra SHA-256](release/SHA256SUMS).
- **Quản lý dịch vụ** hiển thị Backend, Scheduler, Codex, Internet, Facebook và kiểm tra môi trường. Đóng cửa sổ giữ dịch vụ chạy. Mặc định cả hai cờ xuất bản và Scheduler đều tắt.
- Bản desktop dùng một Backend ở `127.0.0.1:39831`. Trình khởi động xác minh dịch vụ, mở vé một lần rồi dùng phiên HttpOnly. Các yêu cầu ghi qua giao diện cần đúng Origin. Không mở cổng này ra ngoài.

### Kiến trúc đóng gói

React và API hiện có dùng đường dẫn tương đối, bao gồm media và luồng sự kiện. Cùng một dịch vụ có thể phục vụ các tệp production và API. Phương án đã chọn dùng cửa sổ ứng dụng của Chromium, Chrome hoặc Edge với trình duyệt mặc định dự phòng. Nhờ vậy gói tận dụng trình duyệt sẵn có và không phải phân phối thêm Chromium hay tạo cầu nối từ trang web sang Node.js. [Tài liệu bảo mật Electron](https://www.electronjs.org/docs/latest/tutorial/security) mô tả các quyền cần cô lập khi tích hợp nội dung web.

`BackEnd/src/desktop.js` giữ cổng trước khi mở dữ liệu và khởi động Scheduler của V3. Dịch vụ và giao diện có vòng đời riêng. Ubuntu dùng một unit systemd user. Windows có tiến trình giám sát và hỗ trợ Task Scheduler. Máy chỉ chạy một dịch vụ desktop tại một thời điểm.

### Build lại từ mã nguồn

Chạy trên Ubuntu 24.04 x64 có Node 22.24.0, npm 10, curl, tar, xz-utils, unzip, dpkg-dev, nsis, 7zip, desktop-file-utils, python3-gi và gir1.2-gdkpixbuf-2.0. Cần hỗ trợ SVG của librsvg. Lệnh `npm run release` tự dựng vùng build tạm, dùng `npm ci` theo lockfile từng phần, biên dịch React và lấy hai runtime [Node.js v22.24.0](https://nodejs.org/dist/v22.24.0/) đã ghim SHA-256. Dùng `AIMO_TOOLS` để đổi thư mục cache runtime, mặc định là `.build-tools/`. Không sao chép node_modules Windows.

Để chỉ build gói Ubuntu, dùng `npm run release:ubuntu`. Chương trình kiểm tra magic bytes, phiên bản, danh sách tệp và SHA-256 trên đường dẫn bàn giao. Dùng tệp `.deb.sha256` đi kèm để kiểm tra lại sau khi chuyển máy.

Chạy `npm run test:desktop` trên máy thử Ubuntu có phiên systemd user và Google Chrome để kiểm tra gói đã build. Các kiểm thử cần cổng localhost, thực hiện trong thư mục tạm với dữ liệu mẫu. Xem giới hạn trong biên bản nghiệm thu. Kịch bản đóng gói nằm trong `desktop/` và `desktop/build.mjs`.

## Cấu trúc chính
- `AGENTS.md`: Nội quy vận hành và ranh giới an toàn bắt buộc.
- `.agents/skills/`: 7 kỹ năng chuyên trách cho 7 nhân viên AI (`Minh`, `Nam`, `Linh`, `Mai`, `Huy`, `Vy`, `An`).
- `knowledge/topics.json`: Từ điển mã chủ đề chuẩn (`football`, `fpt-internet`, `technology`).
- `knowledge/content-categories.json`: Danh mục nội dung có thể quản lý trong Settings; các mã này không thay thế mã chủ đề chuẩn.
- `knowledge/templates/fanpage.json` & `knowledge/fanpages/*.json`: Bộ nhớ thương hiệu chuẩn hóa 14 nhóm thông tin, thiết kế mở rộng cho 10–100 Fanpage.
- `workflows/content-pipeline.md`: Quy trình phối hợp 6 bước giữa 7 nhân viên AI.
- `scripts/check.mjs`, `scripts/check.test.mjs`, `scripts/log-activity.mjs`, `scripts/start-v2.mjs`: Bộ kiểm thử V1, nhật ký hoạt động và lệnh khởi động V2.
- `BackEnd/`: Node.js + Express REST API chạy trên `127.0.0.1:3001`, kiến trúc Repository (`JsonMarketingRepository` sẵn sàng nâng cấp MongoDB).
- `FrontEnd/`: React + TypeScript + Vite + Ant Design + Tailwind CSS chạy trên `127.0.0.1:5173`.
- `data/`: Lưu trữ cục bộ cho dữ liệu duyệt V2 (`v2-db.json`) và tệp tải lên (`uploads/`), tách biệt khỏi `output/<run-id>/posts.json` của V1.
- `docs/ARCHITECTURE-V3.md`: Luồng V1/V2 và ranh giới V3 hiện tại.
- `docs/MASTER-IMPLEMENTATION-STATUS.md`: trạng thái từng Phase, kiểm thử và blocker.
- `docs/USER-GUIDE.md`: khởi động, quản lý page, task và duyệt nội dung.
- `docs/META-FACEBOOK-SETUP.md`: yêu cầu Meta và các bước cần hoàn tất trước tích hợp thật.
- `docs/CODEX-SETUP.md`: cài và kiểm tra Codex CLI chính thức trên Windows/Linux.
- `docs/DEPLOYMENT-UBUNTU.md`: Node, Noto Sans, Chromium headless, systemd, Nginx/HTTPS, backup và restore trên Ubuntu Server 24.04 LTS.

## Đội ngũ 7 nhân viên AI
1. **Minh — Marketing Manager** (`marketing-manager`): Điều phối run, lập `brief.md`, ghi `activity.jsonl`, tổng hợp `report.md`, chạy `check.mjs`.
2. **Nam — Research** (`research`): Tìm kiếm, đối chiếu nguồn thực tế và xuất `research.md` + `sources.json`.
3. **Linh — Strategy** (`strategy`): Lập `calendar.md` theo mã chủ đề chuẩn và múi giờ `+07:00`.
4. **Mai — Content Writer** (`content-writer`): Viết caption, áp dụng `formatting_rules`, `cta_rules`, `footer` và xuất `posts.json` ở trạng thái `draft`/`blocked`.
5. **Huy — Graphic Designer** (`graphic-designer`): Tạo poster SVG/HTML (hoặc render PNG `1080×1080` bằng trình duyệt headless cục bộ nếu có) vào `assets/`, hoặc tạo `visual.kind = "brief"`.
6. **Vy — Video Creator** (`video-creator`): Viết kịch bản video ngắn theo giây vào `video-scripts/` khi brief yêu cầu (chỉ tạo file kịch bản, không tuyên bố đã dựng video).
7. **An — Content Reviewer** (`content-reviewer`): Kiểm duyệt độc lập (ưu tiên chạy trong Subagent ngữ cảnh sạch), xuất `review.md` và chốt trạng thái `ready_for_review` hoặc `blocked`.

## Chuẩn hóa dữ liệu Fanpage & Chủ đề
- Sao chép `knowledge/templates/fanpage.json` để khai báo Fanpage mới trong `knowledge/fanpages/<id>.json`.
- Tách bạch mã chủ đề (`code`: `football`, `fpt-internet`, `technology`) với tên hiển thị tiếng Việt (`label`).
- Toàn bộ quy tắc định dạng (`forbid_markdown_bold`, `hashtags_before_footer`, `max_hashtags`), `footer` theo `scope`, `cta_rules`, `review_rules`, `deduplication_rules` được đọc động từ từng hồ sơ Fanpage, không hardcode trong validator.
- Các thông tin chưa xác nhận (`name_verified`, `audience`, `logo`, `approved_sources`, `service_area`, `offers`) phải giữ nguyên trạng thái chưa xác nhận, không tự điền. Không lưu token, cookie, mật khẩu hay PII khách hàng trong repository.

## Đầu ra mỗi lượt chạy (`output/<run-id>/`)
- `brief.md`: Yêu cầu, giả định và danh sách thông tin thương hiệu còn thiếu.
- `research.md`: Tóm tắt nguồn kiểm chứng và đánh giá bằng tiếng Việt cho người đọc.
- `sources.json`: Danh sách nguồn có cấu trúc (`id`, `url`, `published_at`, `accessed_at`, `verified`) để validator đối chiếu.
- `calendar.md`: Kế hoạch bài viết theo ngày giờ `+07:00`.
- `posts.json`: Bản nháp bài viết theo hợp đồng dữ liệu (`draft`, `blocked`, `ready_for_review`).
- `review.md`: Kết quả kiểm duyệt độc lập theo từng ID bài.
- `report.md`: Báo cáo tổng hợp trình người dùng duyệt cuối.
- `activity.jsonl`: Nhật ký sự kiện thực tế của nhân viên (`pending`, `running`, `completed`, `failed`, `skipped`).
- `assets/`: Chứa các poster HTML/SVG/PNG (nếu tạo được thực tế).
- `video-scripts/`: Chứa kịch bản video ngắn (nếu brief yêu cầu).

## Khởi động và kiểm thử từ mã nguồn cho nhà phát triển (Node.js v22+)

```text
npm ci --prefix BackEnd
npm ci --prefix FrontEnd
npm start
```

Các lệnh trên dùng được trong PowerShell và POSIX shell. Mở giao diện ở `http://127.0.0.1:5173`; API ở `http://127.0.0.1:3001`.

```text
node scripts/start-v2.mjs
```

`npm start` gọi cùng launcher Node.js. Không dùng chung `node_modules` giữa Windows và Ubuntu; cài riêng bằng các lockfile trong `BackEnd/` và `FrontEnd/`.

```text
# Kiểm tra file mẫu
node scripts/check.mjs examples/posts.demo.json

# Chạy validator V1
node --test scripts/check.test.mjs

# Chạy backend API/queue/repository tests
npm test --prefix BackEnd

# Chạy Frontend checks
npm run lint --prefix FrontEnd
npm run build --prefix FrontEnd

# Kiểm tra một lượt chạy thực tế kèm nhật ký hoạt động
node scripts/check.mjs output/<run-id>/posts.json --activity output/<run-id>/activity.jsonl
```

Lưu ý: `scripts/check.mjs` xác thực cấu trúc, quy tắc page, nguồn, file tài nguyên và chống trùng. Người dùng duyệt cuối trong V2; xuất bản Meta chỉ chạy sau khi cấu hình App/permissions và bật rõ cả `PUBLISHING_ENABLED` lẫn `SCHEDULER_ENABLED` nếu dùng worker.

Hướng dẫn triển khai Ubuntu Server 24.04 LTS: [docs/DEPLOYMENT-UBUNTU.md](docs/DEPLOYMENT-UBUNTU.md). Cấu hình systemd/Nginx trong `deploy/` là mẫu; chưa được kích hoạt trên máy chủ.
