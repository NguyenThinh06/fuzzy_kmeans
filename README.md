# Mô phỏng sSFCM và K-Means

Ứng dụng web tiếng Việt mô phỏng từng vòng lặp phân cụm, dùng FastAPI và React + TypeScript + Vite.

## Thuật toán

- **sSFCM:** phân cụm mờ với hệ số `m > 1` và sàn độ thuộc giám sát `ū`. Khi không có ràng buộc dương, cùng công thức trở thành **FCM chuẩn**; kết quả hiển thị chế độ FCM.
- **K-Means thường:** gán mỗi điểm vào tâm gần nhất và tính lại tâm bằng trung bình các điểm trong cụm, không dùng ràng buộc hay hệ số mờ.

## Chức năng

- Một màn hình mô phỏng và tương tác: phát/dừng, tiến/lùi, chọn vòng lặp, điều chỉnh tốc độ.
- Quan sát tâm cụm, quỹ đạo tâm, độ thuộc từng điểm, vùng phân chia minh họa và đường hội tụ.
- Gán/xóa sàn độ thuộc trực tiếp trên đồ thị hoặc nhập qua ma trận bán giám sát `Ū`.
- Chọn tâm bằng K-Means++, ngẫu nhiên hoặc đặt tay trên dữ liệu 2D gốc.
- Sáu bộ dữ liệu UCI trong danh sách chọn: Iris (mặc định), Wine, Ecoli, Glass, WDBC và Vertebral Column.
- Nhập CSV/DATA/TXT; chuẩn hóa Min-Max/Z-Score và chiếu PCA để hiển thị dữ liệu nhiều chiều.
- Popup dữ liệu và kết quả: thuộc tính gốc, nhãn thật nếu có, cụm được gán, độ thuộc U và ràng buộc Ū; lọc, phân trang, chọn điểm trên đồ thị và xuất CSV.
- Nhập ma trận bán giám sát Ū bằng tay, dán vùng ô từ Excel hoặc import CSV; tải file mẫu và xuất lại ma trận.
- Bảng xem trước ngay trong popup nhập CSV, chọn vai trò cột và báo lỗi từng ô trước khi áp dụng.
- Tự lưu CSV đã nhập vào nhóm **Dữ liệu đã nhập** trong bảng chọn; chọn lại sau khi tải lại trang, cập nhật khi sửa dữ liệu và xóa từng bộ khi không cần.
- Chỉnh sửa dữ liệu, thêm/xóa điểm; giữ bản nháp khi đóng popup. Lưu/mở phiên JSON để khôi phục dữ liệu, cấu hình, ràng buộc và bản nháp sau khi đóng trình duyệt.
- Chỉ số nội bộ SSWC, ASSWC, SWC, ASWC, PBM, VRC, DBI; chỉ số ngoại bộ ARI, Jaccard, RI, Accuracy và ma trận nhầm lẫn khi có nhãn thật.

## Bảng kết quả và ma trận bán giám sát

Bấm **Dữ liệu & kết quả** trên thanh công cụ để mở bảng. Sau khi chạy, bảng mặc định hiển thị vòng cuối; bật **Theo vòng lặp đang xem** để đồng bộ với playback. Bấm ID điểm rồi **Xem trên đồ thị** để quay về điểm đó. File kết quả CSV chứa tất cả điểm theo bộ lọc, không chỉ trang đang xem. **Tải dữ liệu CSV** xuất dữ liệu gốc, dùng được cả trước khi chạy mô phỏng.

Với sSFCM, mở **Ma trận bán giám sát Ū** để nhập trực tiếp, dán vùng ô từ Excel hoặc bấm **Import ma trận CSV**. Đây là ma trận sàn độ thuộc, không phải ma trận U do thuật toán tính ra. Mỗi giá trị nằm trong `[0, 1]`; tổng mỗi hàng không vượt quá 1. Hàng toàn 0 không có ràng buộc. Không cần nhãn thật khi nhập ma trận bằng tay hoặc bằng file.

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
- Gán trên đồ thị và sửa trực tiếp trong popup đều cập nhật ma trận này. Sửa một ô trên đồ thị giữ các ô khác của điểm đó, miễn tổng hàng hợp lệ.
- Đổi dữ liệu xóa ma trận cũ. Đổi số cụm yêu cầu xác nhận xóa ma trận/bản nháp. K-Means không dùng ma trận bán giám sát.

## Nhập, sửa dữ liệu và lưu phiên

- **Nhập dữ liệu CSV:** chọn file hoặc dán nội dung, xem bảng ngay bên dưới. Chọn dấu phân cách, dòng tiêu đề, cột nhãn và các cột bỏ qua. CSV có dấu ngoặc kép, dấu phẩy trong nhãn và nhãn có khoảng trắng được giữ nguyên. Ô trống hoặc không phải số trong cột thuộc tính được báo theo ID dòng dữ liệu và cột. Chỉ bấm **Sử dụng dữ liệu** khi bảng hợp lệ; thao tác này thay dữ liệu và xóa ràng buộc/kết quả cũ.
- **Dữ liệu đã nhập:** sau khi sử dụng CSV hợp lệ, bộ dữ liệu tự lưu bằng IndexedDB trên trình duyệt và địa chỉ ứng dụng hiện tại. Chọn lại trong danh sách để mở; tên trùng được thêm `(2)`, `(3)`… Sửa rồi áp dụng sẽ cập nhật đúng bộ đã lưu. Nút **Xóa** cạnh danh sách có bước xác nhận; xóa bộ đang dùng sẽ chuyển về Iris và xóa ràng buộc/bản nháp/kết quả liên quan. Dữ liệu UCI và file gốc trên máy không bị xóa. Nếu trình duyệt không cho lưu, CSV vẫn dùng tạm được và ứng dụng báo rõ; dùng xuất CSV hoặc lưu phiên để giữ bản sao. Xóa dữ liệu trình duyệt, đổi trình duyệt hoặc đổi địa chỉ/cổng ứng dụng sẽ không giữ cùng thư viện dữ liệu.
- **Chỉnh sửa dữ liệu:** trong popup dữ liệu, chọn tab chỉnh sửa để sửa giá trị, nhãn, tên thuộc tính hoặc thêm/xóa điểm. Áp dụng sẽ chạy lại bước chuẩn bị dữ liệu và xóa kết quả cũ. Thêm/xóa điểm làm đổi ID nên cần xóa ràng buộc; sửa giá trị trên cùng điểm giữ ràng buộc. Đóng popup có thể giữ bản nháp, bỏ thay đổi hoặc tiếp tục sửa.
- Ở đầu mỗi thuộc tính có **Bỏ qua** và **Xóa cột**. Bỏ qua giữ nguyên cột trong dữ liệu đã lưu/file phiên để bật lại sau, nhưng không gửi cột đó vào thuật toán. Xóa cột loại cột khỏi dữ liệu khi bấm **Áp dụng dữ liệu**; trước đó có thể **Hủy sửa dữ liệu** để khôi phục. Luôn giữ ít nhất một thuộc tính dùng cho phân cụm. Thay thuộc tính sẽ tính lại phép chiếu và xóa kết quả cũ, giữ ràng buộc theo điểm nếu không thêm/xóa hàng. Bảng kết quả và CSV kết quả chỉ chứa các thuộc tính đang dùng; **Tải dữ liệu CSV** giữ cả cột đang bỏ qua.
- **Lưu phiên / Mở phiên:** dùng file JSON phiên bản 1, tối đa 20 MB. Lưu dữ liệu gốc, thuật toán, tham số, tâm tùy chỉnh, ma trận đang áp dụng và cả bản nháp chưa hợp lệ. Mở phiên kiểm tra file trước khi thay workspace, tính lại phép chiếu và yêu cầu chạy lại kết quả. Phiên không lưu lịch sử mô phỏng để tránh dùng kết quả cũ với cấu hình mới. Bản nháp chỉ ở bộ nhớ trình duyệt đến khi lưu phiên; tải lại trang sẽ mất bản nháp chưa lưu.
- Giới hạn dữ liệu: 5 MB cho file CSV, 10.000 điểm, 100 thuộc tính và 500.000 ô. Mô phỏng lưu đủ mọi vòng lặp; cấu hình có `số điểm × số cụm × max_iter > 2.000.000` bị từ chối kèm hướng dẫn giảm cấu hình, không âm thầm lấy mẫu.
- SSWC/ASSWC được tính mỗi vòng; SWC/ASWC đầy đủ chỉ tính ở vòng cuối với tối đa 800 điểm. Không hiển thị giá trị giản lược dưới tên chỉ số đầy đủ.
- Font giao diện được đóng kèm bản build, không tải từ Google Fonts. Ứng dụng không cần Internet khi chạy cục bộ hoặc chạy từ bản đóng gói `.exe`.

## Đóng gói file `.exe` trên Windows

Cài thêm `pyinstaller` vào môi trường Python rồi chạy script đóng gói:

```powershell
.\.venv\Scripts\python.exe -m pip install pyinstaller
.\build_exe.ps1
```

File thực thi tạo tại `dist\FuzzyKMeansStudio.exe`. Khi mở `.exe`, máy chủ nội bộ tự khởi động trên cổng `8765` (hoặc cổng trống kế tiếp nếu đang bận) và mở trình duyệt mặc định.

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
