# Hướng dẫn import Fanpage

1. Vào **Quản lý Fanpage** và tải template CSV/JSON.
2. Điền ID duy nhất, tên page (đánh dấu verified khi có căn cứ), group, trạng thái, URL, mã topic, thông tin thương hiệu đã xác minh, footer và hotline có căn cứ.
3. Chỉ dùng mã topic trong `knowledge/topics.json`: `football`, `fpt-internet`, `technology`. Không dùng category code để thay topic.
4. Import file CSV/JSON. Backend báo rõ dòng lỗi, ID trùng, URL trùng hoặc topic không hợp lệ; dữ liệu không hợp lệ không được nhập âm thầm.
5. Rà soát profile và điểm completeness. Giá, tốc độ, khuyến mại, khu vực và logo không có căn cứ phải để trống/chưa xác minh.
6. Export JSON/CSV để lưu bản sao. Dùng bản backup trước khi sửa hàng loạt.

API cục bộ hiện có: `GET /api/fanpages`, `POST /api/fanpages/import`, `GET /api/fanpages/export?format=json|csv`, `GET /api/fanpages/import-template?format=json|csv`.
