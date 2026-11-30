# Phòng Thí Nghiệm Mô Phỏng Fuzzy K-Means Có Ràng Buộc

Ứng dụng web tương tác (Tiếng Việt) mô phỏng từng bước và đánh giá hiệu năng các thuật toán **Phân cụm mờ (Fuzzy C-Means)** và **Phân cụm mờ bán giám sát / có ràng buộc**, kế thừa và nâng cấp toàn diện từ bài làm khóa trước (`Project1`) cùng hai tài liệu nền tảng:

1. **Yasunori et al. (2009)** — *On Semi-Supervised Fuzzy c-Means Clustering* (`sSFCM`, `eSFCM` với ràng buộc độ thuộc $\bar{u}_{ki}$).
2. **Vendramin, Campello & Hruschka (2010)** — *Relative Clustering Validity Criteria: A Comparative Overview* (hệ thống chỉ số đánh giá nội bộ & ngoại bộ).
3. **Trần Đình Khang et al. (2020, 2021)** — `MC-FCM` và `sSMC-FCM` (đa hệ số mờ hóa).
4. **Ràng buộc cặp điểm (Pairwise Constraints)** — `PC-FCM` hỗ trợ ràng buộc **Cùng cụm (Must-Link)** và **Khác cụm (Cannot-Link)**.

## Tính năng chính

- **8 thuật toán phân cụm**: `HCM`, `FCM`, `MC-FCM`, `sSFCM (m > 1)`, `sSFCM (m = 1)`, `eSFCM`, `sSMC-FCM`, `PC-FCM`.
- **Mô phỏng từng bước lặp (Step-by-step Playback)**: Play/Pause, tiến/lùi từng vòng lặp, vẽ quỹ đạo dịch chuyển tâm cụm $V^{(t)}$, vùng phân chia mờ (contour), và bảng soi chi tiết vector độ thuộc $u_{k\cdot}$ của từng điểm.
- **Tạo ràng buộc trực quan trên đồ thị**: Click đặt độ thuộc giám sát $\bar{u}_{ki}$, đánh dấu phần tử giám sát cho `sSMC-FCM`, hoặc nối cặp điểm **Must-Link (ML)** / **Cannot-Link (CL)** trực tiếp trên canvas; hỗ trợ sinh ràng buộc tự động theo tỷ lệ % hoặc thử nghiệm gán sai nhãn.
- **Đo hiệu năng theo chuẩn Vendramin (2010)**:
  - Chỉ số nội bộ: `SSWC`, `ASSWC`, `SWC`, `ASWC`, `PBM`, `VRC (Calinski-Harabasz)`, `DBI`.
  - Chỉ số ngoại bộ: `ARI`, `Jaccard`, `RI`, `Accuracy` (ghép nhãn tối ưu Hungarian) + Ma trận nhầm lẫn.
  - Quét số cụm $k$ kèm tương quan Pearson giữa chỉ số nội bộ và ngoại bộ.
- **So sánh đối đầu (Side-by-Side) & Phân tích độ nhạy tham số**: So sánh trực tiếp các thuật toán trên cùng seed khởi tạo và cùng tập ràng buộc.

## Cài đặt & Chạy ứng dụng

### 1. Backend (FastAPI)

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Chạy kiểm thử backend:

```bash
cd backend
pytest -v
```

### 2. Frontend (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

Mở trình duyệt tại `http://localhost:5173`.

## Quy trình Git Workflow

Repository sử dụng nhánh chính `main` và các nhánh tính năng theo từng module (`feat/core-algorithms`, `feat/api-backend`, `feat/frontend-simulator`, `feat/benchmark-polish`), mỗi nhánh đều được kiểm thử (`pytest` + `npm run build`) trước khi gộp vào `main` và đẩy lên GitHub.
