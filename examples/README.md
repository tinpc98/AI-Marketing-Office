Mẫu JSON minh họa bài evergreen (`content_type: "evergreen"`), không phải bài được duyệt để đăng. Ngày giờ chỉ là dữ liệu mẫu theo múi giờ `+07:00`.

- `topic`: mã chủ đề chuẩn khai báo trong `knowledge/topics.json` và hồ sơ fanpage (`football`, `fpt-internet`, `technology`).
- `content_type`: `"news"` (thời sự — bắt buộc có ít nhất 1 nguồn đã `verified: true` trong `sources.json`, nếu thiếu phải chuyển `blocked`), `"evergreen"` (nội dung bền vững) hoặc `"promo"` (quảng cáo/dịch vụ).
- `source_ids`: mảng ID nguồn khớp với `sources.json` (và giải thích trong `research.md`); bài evergreen không chứa tuyên bố thực tế có thể để `[]`.
- `status`: `"draft"`, `"blocked"`, `"ready_for_review"`. `blocked_reason` bắt buộc khi `status === "blocked"` và `null` trong các trường hợp khác.
- `visual.kind`: `"none"`, `"brief"`, `"asset"`; nếu `"asset"` phải trỏ đường dẫn tương đối an toàn trong run (ví dụ `assets/post-01.png` hoặc `.svg`).
- `video_script_path`: `null` nếu không có kịch bản video, hoặc đường dẫn tương đối an toàn trong run (ví dụ `video-scripts/video-01.md`).
