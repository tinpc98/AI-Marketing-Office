# AI Marketing Office V3 — Phòng Marketing AI cục bộ

AI Marketing Office kế thừa pipeline bản nháp V1 và website quản lý V2.1. Dự án hỗ trợ phát triển cục bộ trên Windows và có hướng dẫn triển khai Ubuntu Server 24.04 LTS. Backend mặc định chỉ bind `127.0.0.1`; Meta OAuth/Graph/Publishing có implementation và mock tests nhưng chưa kết nối Page thật, live publishing/scheduler mặc định tắt. Không dùng OpenAI API trả phí; Codex CLI chỉ được chọn khi xác minh đăng nhập ChatGPT, Manual Antigravity vẫn là đường dự phòng.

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

## Khởi động và kiểm thử (Node.js v22+)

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
