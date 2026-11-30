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
- Chỉ số nội bộ SSWC, ASSWC, SWC, ASWC, PBM, VRC, DBI; chỉ số ngoại bộ ARI, Jaccard, RI, Accuracy và ma trận nhầm lẫn khi có nhãn thật.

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
```

## Mã nguồn và tài liệu

- `backend/app/core/algorithms/kmeans.py`: K-Means thường.
- `backend/app/core/algorithms/ss_fcm.py`: sSFCM, bao gồm chế độ FCM khi không có ràng buộc.
- `backend/app/core/evaluation.py`: chỉ số đánh giá.
- `frontend/src/App.tsx`: màn hình mô phỏng.
- [Học thuật toán](HOC_THUAT_TOAN.md): công thức, ví dụ và bài tập.
- Hai PDF trong project cung cấp nền tảng Yasunori (2009) về sSFCM và Vendramin (2010) về chỉ số đánh giá.
