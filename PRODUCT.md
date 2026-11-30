# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

FastAPI, Python, NumPy/SciPy/scikit-learn; React, TypeScript, Vite, HTML5 Canvas và SVG.

## Users

Sinh viên, giảng viên và người học phân cụm mờ bán giám sát.

## Product Purpose

Ứng dụng tiếng Việt giúp quan sát từng bước của sSFCM và K-Means thường. Khi sSFCM không có sàn độ thuộc dương, thuật toán hoạt động như FCM chuẩn.

## Positioning

Một màn hình mô phỏng và tương tác với cấu hình bên trái, canvas ở giữa và kết quả bên phải. Người học có thể gán sàn độ thuộc, đặt tâm, xem quá trình hội tụ và kiểm tra chất lượng kết quả.

## Operating Context

Chạy cục bộ với backend cổng 8000 và frontend cổng 5173. Nền tảng tham khảo: Yasunori et al. (2009) và Vendramin et al. (2010); hai PDF được lưu trong project.

## Capabilities and Constraints

- Hai lựa chọn thuật toán: sSFCM (`m > 1`) và K-Means thường. FCM là chế độ không ràng buộc của sSFCM.
- Ràng buộc duy nhất: sàn độ thuộc `ū`, tổng mỗi hàng không vượt quá 1.
- Phát/dừng, tiến/lùi, thanh vòng lặp, quỹ đạo tâm, độ thuộc từng điểm và đường hội tụ.
- Sinh sàn độ thuộc từ nhãn thật, chọn theo phân tầng hoặc điểm biên; hỗ trợ tỷ lệ 0% để trở về không giám sát.
- Sáu bộ dữ liệu UCI trong danh sách chọn (mặc định Iris), CSV tùy chỉnh, vẽ điểm 2D, chuẩn hóa và PCA 2D cho dữ liệu nhiều chiều.
- Chỉ số nội bộ/ngoại bộ và ma trận nhầm lẫn của phiên mô phỏng.
- Bảng kết quả từng điểm: thuộc tính gốc, nhãn thật, cụm được gán, độ thuộc U và ràng buộc Ū; lọc, phân trang, xuất CSV và chọn điểm trên đồ thị.
- Ma trận bán giám sát Ū nhập tay, dán từ Excel, import/export CSV và tải mẫu theo số cụm; kiểm tra tổng mỗi hàng ≤ 1, đồng bộ với gán trên đồ thị và sinh tự động.

## Evidence on Hand

- Bộ 20 điểm Yasunori và kiểm thử đối chiếu sSFCM với m = 2.
- Kiểm thử K-Means đối chiếu scikit-learn và kiểm thử chỉ số đánh giá.
- Sáu bộ dữ liệu UCI trong `backend/datasets/`.

## Product Principles

1. Công thức và kết quả từng vòng lặp nhất quán.
2. Giao diện tiếng Việt rõ nghĩa, tập trung vào mô phỏng.
3. Tham số và công cụ chỉ hiển thị khi phù hợp với thuật toán đang chọn.
4. Sử dụng nhãn thật cho đánh giá hoặc tạo ràng buộc được yêu cầu; không đưa toàn bộ nhãn vào cập nhật phân cụm.
