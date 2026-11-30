# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

delegated: FastAPI (Python 3.13 + NumPy/SciPy/scikit-learn) backend + React + TypeScript + Vite frontend (với HTML5 Canvas / SVG trực quan hóa mô phỏng từng bước)

## Users

Sinh viên, học viên cao học và giảng viên nghiên cứu các thuật toán phân cụm mờ (Fuzzy C-Means) và phân cụm bán giám sát có ràng buộc trên dữ liệu 2D và dữ liệu đa chiều.

## Product Purpose

Xây dựng ứng dụng web tiếng Việt mô phỏng trực quan và đánh giá hiệu năng các thuật toán Fuzzy K-Means (FCM) có ràng buộc: từ FCM chuẩn, MC-FCM, sSFCM / eSFCM (Yasunori et al., 2009), sSMC-FCM (Trần Đình Khang et al., 2021) đến PC-FCM với ràng buộc cặp điểm Must-Link / Cannot-Link. Thành công nghĩa là người dùng quan sát được từng bước hội tụ, thiết lập ràng buộc trực tiếp trên đồ thị, và kiểm chứng được chỉ số hiệu năng nội bộ/ngoại bộ một cách chính xác.

## Positioning

Không chỉ chạy thuật toán ra bảng số tĩnh như bản PyQt5 khóa trước, ứng dụng hợp nhất cả ba nhánh ràng buộc (độ thuộc sàn $\bar{u}_{ki}$, đa hệ số mờ $M/M'$, và cặp điểm Must-Link / Cannot-Link) trong một phòng thí nghiệm mô phỏng tương tác từng bước lặp kèm kiểm chứng chỉ số theo chuẩn Vendramin et al. (2010).

## Operating Context

- Dựa trên hai tài liệu gốc: `FCM-Bán-giám-sát-yasunori2009.pdf` và `Relative-Clustering-Validity-Criteria-A-Comparative-Overview-2010.pdf`, cùng mã nguồn tham khảo khóa trước (`Project1`).
- Quản lý quy trình phát triển và CI trên GitHub repository `https://github.com/NguyenThinh06/fuzzy_kmeans.git`.

## Capabilities and Constraints

- Ngôn ngữ giao diện: 100% Tiếng Việt rõ nghĩa chuyên ngành.
- Hỗ trợ 4 nhóm thuật toán: Không ràng buộc (`HCM`, `FCM`, `MC-FCM`), Ràng buộc độ thuộc (`sSFCM m>1`, `sSFCM m=1`, `eSFCM`), Ràng buộc đa hệ số mờ (`sSMC-FCM`), và Ràng buộc cặp điểm Must-Link / Cannot-Link (`PC-FCM`).
- Mô phỏng từng bước lặp (`Play`, `Pause`, `Step Forward`, `Step Back`, thanh kéo vòng lặp), vẽ quỹ đạo tâm cụm, độ mờ điểm, liên kết ML/CL, và vùng contour quyết định.
- Đánh giá đầy đủ chỉ số nội bộ (`SSWC`, `ASSWC`, `SWC`, `ASWC`, `PBM`, `VRC`, `DBI`) và ngoại bộ (`ARI`, `Jaccard`, `RI`, `Accuracy` qua Hungarian matching), kèm phân tích quét số cụm $k$ và so sánh đối đầu Side-by-Side.
- Hỗ trợ 20 điểm chuẩn Yasunori (2009), Ruspini (75 điểm), trình sinh dữ liệu 2D (Blobs, Two Moons, vòng tròn, nhiễu), 6 bộ UCI (`Iris`, `Wine`, `Ecoli`, `Glass`, `WDBC`, `Vertebral Column`) qua PCA 2D, và tải lên CSV/TXT tùy chỉnh.

## Evidence on Hand

- Bộ 20 điểm và kết quả Bảng II–V trong `FCM-Bán-giám-sát-yasunori2009.pdf` để kiểm chứng số học.
- So sánh 40 chỉ số trong `Relative-Clustering-Validity-Criteria-A-Comparative-Overview-2010.pdf`.
- 6 bộ dữ liệu chuẩn UCI sao chép vào `backend/datasets/`.

## Product Principles

1. Chính xác toán học trước hết: tái hiện đúng công thức các bài báo gốc, khắc phục toàn bộ lỗi chia 0, rò rỉ nhãn hay sai lệch chỉ số.
2. Trực quan hóa phục vụ hiểu bản chất: mọi ràng buộc, bước nhảy tâm cụm và sự thay đổi độ thuộc đều quan sát được ngay trên mặt phẳng dữ liệu.
3. Thí nghiệm có kiểm soát: hỗ trợ so sánh song song với cùng seed khởi tạo và bộ đo khách quan.
4. Giao diện tiếng Việt chuẩn xác, gọn gàng, mật độ thông tin kỹ thuật cao nhưng không rối mắt.
