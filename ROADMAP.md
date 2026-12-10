# Kế hoạch phát triển
V1 — Codex Skills, dữ liệu theo page, workflow, bản nháp JSON, kiểm duyệt. Nghiệm thu: chạy 3 bài của 1 page, đúng footer, không bịa tin, rõ asset còn thiếu, validator PASS.
V2 — Web quản lý page, nhập JSON, thư viện nội dung/ảnh, trạng thái draft/review/approved, lịch trực quan, phân quyền. Nghiệm thu: import không trùng ID, preview chính xác, duyệt thủ công, lưu múi giờ.
V3 — Meta Graph API + backend scheduler. Thử một page đã cấp quyền, lưu token an toàn, idempotency, retry, log lỗi, hủy lịch, không đăng bài chưa duyệt. Nghiệm thu bằng bài thật có sự đồng ý.
V4 — Analytics, template poster, video, nguồn tin và tích hợp AI qua cơ chế chính thức nếu có nhu cầu. Không phụ thuộc API ở V1. Không tự động mua dịch vụ.
