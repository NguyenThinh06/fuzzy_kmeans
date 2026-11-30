# Mô phỏng sSFCM và K-Means

Ứng dụng web tiếng Việt mô phỏng từng vòng lặp phân cụm, dùng FastAPI và React + TypeScript + Vite.

## Thuật toán

- **sSFCM:** phân cụm mờ với hệ số `m > 1` và sàn độ thuộc giám sát `ū`. Khi không có ràng buộc dương, cùng công thức trở thành **FCM chuẩn**; kết quả hiển thị chế độ FCM.
- **K-Means thường:** gán mỗi điểm vào tâm gần nhất và tính lại tâm bằng trung bình các điểm trong cụm, không dùng ràng buộc hay hệ số mờ.

## Chức năng

- Một màn hình mô phỏng và tương tác: phát/dừng, tiến/lùi, chọn vòng lặp, điều chỉnh tốc độ.
- Quan sát tâm cụm, quỹ đạo tâm, độ thuộc từng điểm, vùng phân chia minh họa và đường hội tụ.
- Gán/xóa sàn độ thuộc trực tiếp trên đồ thị hoặc sinh từ nhãn thật theo tỷ lệ, chiến lược chọn điểm và mức gán sai nhãn.
- Chọn tâm bằng K-Means++, ngẫu nhiên hoặc đặt tay trên dữ liệu 2D gốc.
- Sáu bộ dữ liệu UCI trong danh sách chọn: Iris (mặc định), Wine, Ecoli, Glass, WDBC và Vertebral Column.
- Nhập CSV/DATA/TXT hoặc tự vẽ điểm 2D; chuẩn hóa Min-Max/Z-Score và chiếu PCA để hiển thị dữ liệu nhiều chiều.
- Bảng dữ liệu và kết quả: thuộc tính gốc, nhãn thật nếu có, cụm được gán, độ thuộc U và ràng buộc Ū; lọc, phân trang, chọn điểm trên đồ thị và xuất CSV.
- Nhập ma trận bán giám sát Ū bằng tay, dán vùng ô từ Excel hoặc import CSV; tải file mẫu và xuất lại ma trận.
- Chỉ số nội bộ SSWC, ASSWC, SWC, ASWC, PBM, VRC, DBI; chỉ số ngoại bộ ARI, Jaccard, RI, Accuracy và ma trận nhầm lẫn khi có nhãn thật.

## Bảng kết quả và ma trận bán giám sát

Bên dưới vùng mô phỏng có bảng kết quả. Sau khi chạy, bảng mặc định hiển thị vòng cuối; bật **Theo vòng lặp đang xem** để đồng bộ với playback. Bấm ID điểm để chọn điểm đó trên đồ thị. File kết quả CSV chứa tất cả điểm theo bộ lọc, không chỉ trang đang xem.

Với sSFCM, nhập trực tiếp ma trận **Ū** ở phần bên dưới, dán vùng ô từ Excel hoặc bấm **Import ma trận CSV**. Đây là ma trận sàn độ thuộc, không phải ma trận U do thuật toán tính ra. Mỗi giá trị nằm trong `[0, 1]`; tổng mỗi hàng không vượt quá 1. Hàng toàn 0 không có ràng buộc. Không cần nhãn thật khi nhập ma trận bằng tay hoặc bằng file.

Ví dụ file cho dữ liệu đang chọn có 3 cụm:

```csv
point_id,cluster_1,cluster_2,cluster_3
1,0.35,0.25,0
3,0,0,0.6
```

- `point_id` là ID từ 1 trong bảng dữ liệu hiện tại, không phải nhãn thật hay cột ID trong file gốc. File phải dùng đúng thứ tự dữ liệu hiện tại.
- Cho phép chỉ ghi các điểm có ràng buộc, theo thứ tự bất kỳ. Điểm không xuất hiện nhận hàng toàn 0; ID trùng bị từ chối.
- Hỗ trợ CSV dấu phẩy/dấu chấm phẩy và TSV; dùng dấu chấm thập phân, file tối đa 5 MB. **Tải file mẫu** để có đúng số cột theo số cụm hiện tại.
- Import và sửa ô tạo bản nháp. Kiểm tra rồi bấm **Áp dụng ma trận** để thay toàn bộ ràng buộc cũ và chạy lại mô phỏng. **Hủy chỉnh sửa** giữ ma trận đang áp dụng.
- Sinh tự động và gán trên đồ thị cùng cập nhật ma trận này. Sửa một ô trên đồ thị giữ các ô khác của điểm đó, miễn tổng hàng hợp lệ.
- Đổi dữ liệu xóa ma trận cũ. Đổi số cụm yêu cầu xác nhận xóa ma trận/bản nháp. K-Means không dùng ma trận bán giám sát.

## Chạy trên Windows

Tại thư mục project, tạo môi trường và cài thư viện backend:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
```

Chạy backend:

```powershell
cd backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Mở một terminal khác, chạy frontend:

```powershell
cd frontend
npm install
npm run dev
```

Ứng dụng: http://localhost:5173. Tài liệu API: http://localhost:8000/docs.

## Kiểm tra

```powershell
cd backend
..\.venv\Scripts\python.exe -m pytest -q
```

```powershell
cd frontend
npm run build
npx playwright install chromium
npm test
```

`npm test` chạy kiểm thử xử lý ma trận và kiểm thử trình duyệt với backend thật trên cổng 8001, frontend cổng 5174; cần hai cổng này trống. Trên Windows, cấu hình tự dùng Python trong `.venv`; có thể đặt biến `PYTHON` để chọn trình thông dịch khác.

## Mã nguồn và tài liệu

- `backend/app/core/algorithms/kmeans.py`: K-Means thường.
- `backend/app/core/algorithms/ss_fcm.py`: sSFCM, bao gồm chế độ FCM khi không có ràng buộc.
- `backend/app/core/evaluation.py`: chỉ số đánh giá.
- `frontend/src/App.tsx`: màn hình mô phỏng.
- [Học thuật toán](HOC_THUAT_TOAN.md): công thức, ví dụ và bài tập.
- Hai PDF trong project cung cấp nền tảng Yasunori (2009) về sSFCM và Vendramin (2010) về chỉ số đánh giá.
