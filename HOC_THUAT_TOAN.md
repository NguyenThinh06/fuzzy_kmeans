# Học nhanh: sSFCM, FCM và K-Means

Project có hai lựa chọn: **sSFCM** và **K-Means thường**. **FCM** là trường hợp sSFCM không có ràng buộc, không phải một mục chọn riêng.

## Ký hiệu

| Ký hiệu | Ý nghĩa | Trong code |
|---|---|---|
| \(x_i\) | Điểm dữ liệu | `X[i]` |
| \(v_j\) | Tâm cụm | `V[j]` |
| \(u_{ij}\) | Độ thuộc của điểm i vào cụm j | `U[i, j]` |
| \(\bar u_{ij}\) | Sàn độ thuộc giám sát | `u_bar[i, j]` |
| \(d_{ij}^2\) | Khoảng cách Euclidean bình phương | `sq_dists[i, j]` |
| \(m\) | Hệ số mờ hóa, lớn hơn 1 | `m` |

Độ thuộc phải không âm và tổng mỗi hàng bằng 1. `[0.7, 0.3]` nghĩa là điểm nghiêng về cụm 1, nhưng vẫn có độ thuộc vào cụm 2. Độ thuộc mờ không mặc nhiên là xác suất thống kê.

## K-Means thường

Mã nguồn: [kmeans.py](backend/app/core/algorithms/kmeans.py), hàm `run_kmeans`.

1. Khởi tạo tâm.
2. Gán mỗi điểm vào tâm gần nhất: độ thuộc chỉ là 0 hoặc 1.
3. Tính lại tâm bằng trung bình các điểm được gán.
4. Lặp lại đến khi tâm dịch chuyển đủ ít hoặc hết số vòng lặp.

$$
J=\sum_i\sum_j u_{ij}\|x_i-v_j\|^2
$$

K-Means không dùng sàn giám sát và không dùng tham số mờ hóa.

## FCM: hiểu trước khi học sSFCM

FCM cho điểm thuộc nhiều cụm ở các mức khác nhau. Khi khoảng cách khác 0:

$$
q_{ij}=\frac{(d_{ij}^2)^{-1/(m-1)}}{\sum_\ell(d_{i\ell}^2)^{-1/(m-1)}}
$$

Ví dụ, điểm cách hai tâm lần lượt 1 và 2. Với m = 2, các trọng số là `[1, 0.25]`, chuẩn hóa thành **[0.8, 0.2]**.

Tâm mới:

$$
v_j=\frac{\sum_i q_{ij}^m x_i}{\sum_i q_{ij}^m}
$$

Hàm mục tiêu:

$$
J=\sum_i\sum_j q_{ij}^m d_{ij}^2
$$

Với các khoảng cách dương cố định, m gần 1 làm độ thuộc sắc hơn; m lớn làm độ thuộc mờ hơn. Trường hợp trùng tâm được code xử lý riêng để tránh chia 0.

## sSFCM: giữ sàn, phân phối phần còn lại

Mã nguồn: [ss_fcm.py](backend/app/core/algorithms/ss_fcm.py), hàm `run_ssfcm`.

Sàn `[0.6, 0]` nghĩa là điểm phải có độ thuộc vào cụm 1 ít nhất 0.6. Tổng sàn trên mỗi điểm không được vượt quá 1.

Phần độ thuộc còn tự do:

$$
r_i=1-\sum_j\bar u_{ij}
$$

Tính q theo công thức FCM ở trên, rồi:

$$
u_{ij}=\bar u_{ij}+r_iq_{ij}
$$

Ví dụ: q = `[0.2, 0.8]`, sàn `[0.6, 0]`:

$$
u_i=[0.6,0]+0.4[0.2,0.8]=[0.68,0.32]
$$

### Cập nhật tâm

$$
w_{ij}=(u_{ij}-\bar u_{ij})^m,\qquad
v_j=\frac{\sum_i w_{ij}x_i}{\sum_i w_{ij}}
$$

Hàm mục tiêu:

$$
J=\sum_i\sum_j (u_{ij}-\bar u_{ij})^m d_{ij}^2
$$

**Điểm dễ nhầm:** tâm dùng phần độ thuộc vượt sàn, không dùng toàn bộ U. Nếu tổng sàn của một điểm bằng 1, điểm đó không còn phần vượt sàn và không đóng góp vào cập nhật tâm của công thức này.

### Không có ràng buộc thì thành FCM

Khi mọi sàn bằng 0:

$$
r_i=1,\qquad u_{ij}=q_{ij},\qquad w_{ij}=u_{ij}^m
$$

Đây chính là công thức FCM. Vì vậy chọn sSFCM rồi xóa hết ràng buộc là đủ để chạy FCM chuẩn. Kết quả trả về ghi `algorithm: "FCM"`.

## So sánh nhanh

| Trường hợp | Độ thuộc | Trọng số cập nhật tâm | Giám sát |
|---|---|---|---|
| K-Means | 0 hoặc 1 | u | Không dùng |
| sSFCM không ràng buộc, tức FCM | Mờ | u^m | Không |
| sSFCM có sàn | Mờ, không thấp hơn sàn | (u − ū)^m | Sàn độ thuộc |

## Đọc giao diện và kết quả

- **Số cụm:** số tâm cần tìm.
- **Khởi tạo:** K-Means++, ngẫu nhiên hoặc đặt tay trên đồ thị 2D gốc.
- **Seed:** giúp tái lập các thao tác ngẫu nhiên.
- **Max lặp:** giới hạn số vòng lặp.
- **Epsilon:** dừng khi độ dịch chuyển lớn nhất của các tâm không vượt ngưỡng này.
- **Nhãn cứng:** lấy cụm có độ thuộc lớn nhất, dùng cho tô màu và các chỉ số đánh giá.
- **Độ thỏa mãn giám sát:** kiểm tra cả giữ sàn lẫn nhãn cứng đúng cụm mục tiêu.
- **PCA:** phục vụ hiển thị dữ liệu nhiều chiều; phân cụm vẫn chạy trên các đặc trưng đã chọn chuẩn hóa.
- **Vùng phân chia:** minh họa hình học từ các tâm; không biểu diễn sàn giám sát riêng của từng điểm.

Một snapshot ghi tâm mới, độ thuộc của bước cập nhật và hàm mục tiêu tính với đúng tâm mới đó.

### Chỉ số đánh giá

| Chỉ số | Hướng tốt |
|---|---|
| SSWC, ASSWC, SWC, ASWC | Cao hơn |
| PBM, VRC | Cao hơn |
| DBI | Thấp hơn |
| ARI, Jaccard, RI, Accuracy | Cao hơn; cần nhãn thật |

SWC và ASWC đầy đủ được tính ở vòng cuối. Accuracy dùng ghép nhãn Hungarian để không bị sai chỉ vì đổi tên cụm. Không nên so trực tiếp hai giá trị hàm mục tiêu có định nghĩa khác nhau để kết luận thuật toán nào tốt hơn.

## Thực hành trong 5 phút

1. Chọn bộ 20 điểm Yasunori.
2. Chọn K-Means thường, chạy và xem độ thuộc của điểm #9, #10.
3. Chuyển sang sSFCM, xóa ràng buộc: ứng dụng báo chạy FCM chuẩn.
4. Chạy với m = 2, quan sát độ thuộc mờ.
5. Đặt sàn 0.3 rồi 0.6 cho #9, #10 về cụm mục tiêu; chạy lại và so sánh.
6. Dùng tiến/lùi từng vòng để quan sát tâm và độ thuộc thay đổi.

Số thứ tự cụm là tên quy ước. Kiểm tra vị trí tâm để chọn đúng cụm mục tiêu khi đặt sàn.

## Tự kiểm tra

1. Vì sao sSFCM không có ràng buộc trở thành FCM?
2. Với q = `[0.2, 0.8]` và sàn `[0.6, 0]`, độ thuộc mới là gì?
3. Tâm sSFCM dùng trọng số u^m hay (u − ū)^m?
4. Tăng m làm độ thuộc sắc hơn hay mờ hơn?
5. K-Means có dùng sàn độ thuộc không?

Đáp án: (1) ū = 0 nên phần dư bằng 1, các công thức trở về FCM; (2) `[0.68, 0.32]`; (3) `(u − ū)^m`; (4) mờ hơn với các khoảng cách dương cố định; (5) không.

## Thứ tự đọc code

1. [base.py](backend/app/core/algorithms/base.py): khoảng cách, khởi tạo, công thức độ thuộc và trung bình có trọng số.
2. [kmeans.py](backend/app/core/algorithms/kmeans.py): gán cứng và cập nhật tâm.
3. [ss_fcm.py](backend/app/core/algorithms/ss_fcm.py): sàn độ thuộc và chế độ FCM.
4. [engine.py](backend/app/core/engine.py): chọn thuật toán, chiếu dữ liệu, tạo ràng buộc và đóng gói kết quả.
5. [test_yasunori.py](backend/tests/test_yasunori.py): ví dụ đối chiếu bài báo.
