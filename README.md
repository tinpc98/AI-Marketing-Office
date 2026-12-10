# AI Marketing Office V1 — Phòng Marketing AI
Bản khởi động dùng Codex đăng nhập bằng ChatGPT. Không cần API key, không cài dependency. Đây là bộ quy trình làm việc tạo bản nháp, không phải dịch vụ tự chạy 24/7 hay công cụ đăng Facebook.

## Mở trên Windows
1. Giải nén ZIP vào một thư mục riêng, ví dụ `D:\Dự Án\AI-Marketing-Office-V1` (không đặt trong Edunity).
2. Mở thư mục gốc bằng Codex trong ChatGPT desktop hoặc Codex IDE extension; đăng nhập bằng tài khoản ChatGPT. Hoặc nếu đã có Codex CLI, mở PowerShell ở thư mục này và chạy `codex`.
3. Kiểm tra thấy `AGENTS.md`, `.agents/skills/`, `knowledge/`, `workflows/` và `scripts/`.
4. Dán prompt đầu tiên trong `PROMPTS.md`. Nếu client không tự nhận Skills, yêu cầu đọc trực tiếp các SKILL.md liên quan.
5. Kiểm tra bản nháp trong `output/<run-id>/`. Mở report.md và posts.json. Có Node.js thì chạy `node scripts/check.mjs output/<run-id>/posts.json` để kiểm tra cấu trúc.

## Hồ sơ thương hiệu
`knowledge/fanpages/fpt-football.json` là ví dụ dựa trên yêu cầu đã có, chưa phải fanpage đã xác minh. Sửa tên, phạm vi kinh doanh, nguồn được phép, chính sách thương hiệu trước khi dùng thật. Sao chép `knowledge/templates/fanpage.json` cho mỗi page còn lại, đặt ID duy nhất, bổ sung vào `knowledge/fanpages/`. Không lưu token, mật khẩu, cookie hay thông tin khách hàng trong repo.

## Quy trình
Manager → Research → Strategy → Content + Designer + Video (nếu cần) → Reviewer → bạn duyệt. Mỗi Skill là quy trình chuyên môn, không mặc định là một tiến trình AI độc lập. Có thể chạy tuần tự trong một phiên Codex; nếu client có hỗ trợ subagents và bạn muốn dùng, cho phép Manager phân công theo nhóm và tổng hợp. Không dùng nhiều subagent khi một tác vụ nhỏ là đủ. Việc dùng Codex vẫn chịu hạn mức ChatGPT.

## Đầu ra
- `brief.md`: yêu cầu, giả định và phạm vi.
- `research.md`: nguồn, mốc thời gian, sự kiện kiểm chứng và điểm chưa biết.
- `calendar.md`: kế hoạch nội dung.
- `posts.json`: bản nháp theo hợp đồng dữ liệu.
- `review.md`: kiểm tra từng bài, lý do giữ hoặc trả lại.
- `report.md`: tổng hợp để người dùng duyệt.
- `assets/`: nếu có, chứa ảnh do người dùng cung cấp hoặc poster tạo từ template. Nếu không có công cụ ảnh, chỉ tạo brief/prompt.

V1 không đăng, không lập lịch thật, không giả vờ tạo ảnh/video nếu công cụ không có, không gọi API trả phí. Ngày giờ trong bản nháp chỉ là đề xuất. Bản nháp có thể nhập vào website quản lý ở V2 sau khi xây dựng và kiểm thử Meta Graph API.

## Kiểm thử
`node scripts/check.mjs examples/posts.demo.json` phải PASS. Kiểm tra này chỉ xác nhận cấu trúc, không xác minh sự thật hay chất lượng bài.

Tài liệu chính thức: https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan ; https://developers.openai.com/blog/skills-agents-sdk
