# Quy trình sản xuất nội dung V1

## Đội hình 7 nhân viên AI
1. **Minh — Marketing Manager** (`marketing-manager`): Điều phối toàn bộ lượt chạy, lập `brief.md`, ghi `activity.jsonl`, tổng hợp `report.md`, chạy validator.
2. **Nam — Research** (`research`): Tìm kiếm, đối chiếu nguồn chính thức và xuất `research.md` + `sources.json`.
3. **Linh — Strategy** (`strategy`): Lập lịch nội dung `calendar.md` theo mã chủ đề chuẩn và múi giờ `+07:00`.
4. **Mai — Content Writer** (`content-writer`): Viết caption đúng giọng văn, `formatting_rules`, `cta_rules`, `footer` và xuất `posts.json`.
5. **Huy — Graphic Designer** (`graphic-designer`): Thiết kế visual brief hoặc xuất poster SVG/HTML/PNG thực tế vào `assets/`.
6. **Vy — Video Creator** (`video-creator`): Viết kịch bản video ngắn theo giây vào `video-scripts/` khi brief có yêu cầu video.
7. **An — Content Reviewer** (`content-reviewer`): Kiểm duyệt độc lập (ưu tiên chạy ở Subagent ngữ cảnh sạch), xuất `review.md` và chốt trạng thái `ready_for_review` hoặc `blocked`.

## Trình tự thực hiện từng lượt chạy (`output/<run-id>/`)
1. **Khởi tạo (`Minh`)**: Đọc brief, đọc hồ sơ `knowledge/fanpages/<id>.json` và `knowledge/topics.json`. Tạo thư mục `output/<run-id>/`, lưu `brief.md`, khởi tạo `activity.jsonl` qua `scripts/log-activity.mjs`.
2. **Nghiên cứu & Kiểm chứng (`Nam`)**: Phân loại yêu cầu theo `content_type` (`news`, `evergreen`, `promo`). Tìm và đối chiếu nguồn cho bài thời sự/dữ liệu thực tế. Xuất `research.md` (cho người đọc) và `sources.json` (cho validator). Thiếu nguồn thì đánh dấu rõ để chuyển bài liên quan sang `blocked`.
3. **Lập kế hoạch (`Linh`)**: Dựa trên `brief.md`, hồ sơ fanpage và `research.md`, lập `calendar.md` với ID bài duy nhất, mã `topic` chuẩn (`football`, `fpt-internet`, `technology`), `content_type`, khung giờ `+07:00` đề xuất và `source_ids`.
4. **Sản xuất nội dung & Tài nguyên (`Mai`, `Huy`, `Vy`)**:
   - `Mai` viết `posts.json` (khởi tạo `draft` hoặc `blocked`), kiểm soát `formatting_rules`, `cta_rules` và `footer` đúng `scope`.
   - `Huy` bổ sung trường `visual`: tạo poster SVG/HTML/PNG vào `assets/` (`kind: "asset"`) nếu có công cụ phù hợp và không vi phạm bản quyền; nếu không, đặt `kind: "brief"` và `asset_path: null`.
   - `Vy` viết kịch bản vào `video-scripts/` và gắn `video_script_path` nếu brief có yêu cầu video.
5. **Kiểm duyệt độc lập (`An`)**: Kiểm tra từng bài trong `posts.json` độc lập với lời giải thích của người viết (đối chiếu `sources.json`, `research.md`, hồ sơ fanpage, quyền asset, `assets/`, `video-scripts/`). Ghi `review.md` và cập nhật trạng thái (`ready_for_review` hoặc `blocked`). Cho phép sửa tối đa 1 vòng rồi kiểm lại.
6. **Nghiệm thu kỹ thuật & Tổng hợp (`Minh`)**: Chạy `node scripts/check.mjs output/<run-id>/posts.json --activity output/<run-id>/activity.jsonl`. Tổng hợp `report.md` nêu rõ bài chờ duyệt, bài bị block, danh sách asset/video script, chế độ thực thi (Subagent thực tế hoặc mô phỏng tuần tự) và kết quả validator. Trả kết quả để người dùng duyệt cuối.

## Nguyên tắc toàn vẹn dữ liệu
- Mỗi lượt chạy tự chứa trong `output/<run-id>/`, không ghi đè lượt chạy cũ.
- Trạng thái nhiệm vụ trong `activity.jsonl` (`pending`, `running`, `completed`, `failed`, `skipped`) tách biệt hoàn toàn với trạng thái bài viết trong `posts.json` (`draft`, `blocked`, `ready_for_review`).
- Mọi sự kiện trong `activity.jsonl` phải phản ánh đúng thời điểm và kết quả thực tế đã diễn ra.
