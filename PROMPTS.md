# Prompt vận hành

## 01 — Kiểm tra phòng Marketing
Đọc `AGENTS.md`, `README.md`, `knowledge/topics.json` và kiểm tra toàn bộ `.agents/skills/`. Liệt kê 7 nhân viên AI (`Minh`, `Nam`, `Linh`, `Mai`, `Huy`, `Vy`, `An`), xác nhận hồ sơ fanpage mẫu trong `knowledge/fanpages/` và quy trình `workflows/content-pipeline.md`. Nếu có Node.js, chạy `node scripts/check.mjs examples/posts.demo.json` và `node --test scripts/check.test.mjs`. Báo trung thực những gì đã kiểm thử và chưa kiểm thử. Không cài thêm phần mềm, không gọi API trả phí, không đăng bài, không sửa các file gốc.

## 02 — Chạy thử nội dung (1 Fanpage × 3 bài)
Dùng skill `marketing-manager` (`Minh`) để điều phối phòng Marketing AI chuẩn bị tối đa 3 bản nháp cho page ID `fpt-football`, theo ngày do người dùng nêu và múi giờ `+07:00`. Đây là prompt mẫu; không tự chạy Codex CLI, không xác nhận job, không đăng Facebook nếu người dùng chưa yêu cầu rõ trong lượt hiện tại:
1. 1 bài tin tức bóng đá (`topic: "football"`, `content_type: "news"`) có nguồn kiểm chứng thực tế ghi trong `research.md` và `sources.json` (nếu không xác minh được thì chuyển `blocked`, không bịa).
2. 1 bài tương tác bóng đá evergreen (`topic: "football"`, `content_type: "evergreen"`, `source_ids: []`).
3. 1 bài giới thiệu Internet FPT cho gia đình (`topic: "fpt-internet"`, `content_type: "promo"`) không nêu giá cước, tốc độ gói hay khuyến mại chưa xác nhận, chỉ dùng thông tin liên hệ đã xác nhận.

Đọc hồ sơ thương hiệu `knowledge/fanpages/fpt-football.json`, tuân thủ `formatting_rules` (cấm `**`, hashtag trước footer), dùng đúng `footer` theo phạm vi `scope`. Chỉ tạo asset thực tế nếu công cụ cục bộ có sẵn; nếu chưa có thì dùng visual brief. Ghi nhật ký thực tế qua `scripts/log-activity.mjs`, kiểm tra bằng validator, báo rõ bài `ready_for_review`, bài `blocked`, tài nguyên ảnh/video và thông tin còn thiếu. Không gọi API AI trả phí, không tự duyệt và không đăng bài.

## 03 — Sau khi thử thành công (Lịch 7 ngày)
Lập kế hoạch 7 ngày cho những fanpage đã có hồ sơ thật trong `knowledge/fanpages/`, mỗi page 1 bài/ngày theo mã chủ đề chuẩn trong `knowledge/topics.json` (`football`, `fpt-internet`, `technology`). Chỉ lập `calendar.md` và ghi `activity.jsonl` trước, chưa viết hàng loạt. Đối chiếu các bài đã có trong `output/` để tránh trùng chủ đề, ghi rõ các nguồn cần xác minh và ngày giờ đề xuất `+07:00`. Chờ tôi chọn bài cần triển khai.
