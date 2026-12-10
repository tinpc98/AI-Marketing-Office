# Prompt vận hành

## 01 — Kiểm tra phòng Marketing
Đọc `AGENTS.md`, `README.md`, `knowledge/topics.json` và kiểm tra toàn bộ `.agents/skills/`. Liệt kê 7 nhân viên AI (`Minh`, `Nam`, `Linh`, `Mai`, `Huy`, `Vy`, `An`), xác nhận hồ sơ fanpage mẫu trong `knowledge/fanpages/` và quy trình `workflows/content-pipeline.md`. Nếu có Node.js, chạy `node scripts/check.mjs examples/posts.demo.json` và `node --test scripts/check.test.mjs`. Báo trung thực những gì đã kiểm thử và chưa kiểm thử. Không cài thêm phần mềm, không gọi API trả phí, không đăng bài, không sửa các file gốc.

## 02 — Chạy thử thật (1 Fanpage × 3 bài)
Dùng skill `marketing-manager` (`Minh`) để điều phối phòng Marketing AI thực hiện 3 bản nháp Facebook cho fanpage `fpt-football` vào ngày mai theo giờ Việt Nam (`+07:00`):
1. 1 bài tin tức bóng đá (`topic: "football"`, `content_type: "news"`) có nguồn kiểm chứng thực tế ghi trong `research.md` và `sources.json` (nếu không xác minh được thì chuyển `blocked`, không bịa).
2. 1 bài tương tác bóng đá evergreen (`topic: "football"`, `content_type: "evergreen"`, `source_ids: []`).
3. 1 bài giới thiệu Internet FPT cho gia đình (`topic: "fpt-internet"`, `content_type: "promo"`) không nêu giá cước, tốc độ gói hay khuyến mại chưa xác nhận, chỉ dùng thông tin liên hệ đã xác nhận.

Đọc hồ sơ thương hiệu `knowledge/fanpages/fpt-football.json`, tuân thủ `formatting_rules` (cấm `**`, hashtag trước footer), dùng đúng `footer` theo phạm vi `scope`, tạo poster `1080×1080` bằng HTML/SVG (ưu tiên render PNG cục bộ nếu môi trường hỗ trợ) hoặc visual brief, và tạo 1 kịch bản video ngắn 30 giây trong `video-scripts/` nếu được yêu cầu. Ghi nhật ký thực tế vào `activity.jsonl` qua `scripts/log-activity.mjs`. Giao `An — Content Reviewer` kiểm duyệt độc lập (ưu tiên chạy Subagent tách biệt ngữ cảnh nếu môi trường hỗ trợ) và chạy `node scripts/check.mjs output/<run-id>/posts.json --activity output/<run-id>/activity.jsonl`. Không đăng bài, không gọi API trả phí. Báo cáo bài chờ duyệt (`ready_for_review`), bài `blocked`, tài nguyên ảnh/video và điểm cần xác nhận.

## 03 — Sau khi thử thành công (Lịch 7 ngày)
Lập kế hoạch 7 ngày cho những fanpage đã có hồ sơ thật trong `knowledge/fanpages/`, mỗi page 1 bài/ngày theo mã chủ đề chuẩn trong `knowledge/topics.json` (`football`, `fpt-internet`, `technology`). Chỉ lập `calendar.md` và ghi `activity.jsonl` trước, chưa viết hàng loạt. Đối chiếu các bài đã có trong `output/` để tránh trùng chủ đề, ghi rõ các nguồn cần xác minh và ngày giờ đề xuất `+07:00`. Chờ tôi chọn bài cần triển khai.
