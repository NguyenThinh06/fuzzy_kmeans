import { useEffect, useRef } from "react";
import { X } from "lucide-react";

interface TheoryDrawerProps {
  open: boolean;
  onClose: () => void;
}

const METRICS = [
  ["SSWC / ASSWC", "Càng cao", "Đánh giá độ gắn kết và tách biệt dựa trên khoảng cách đến tâm đại diện."],
  ["SWC / ASWC", "Càng cao", "Đánh giá silhouette theo khoảng cách giữa các điểm; tính đầy đủ ở vòng cuối với tối đa 800 điểm. Dữ liệu lớn hơn chỉ hiển thị SSWC/ASSWC giản lược."],
  ["PBM / VRC", "Càng cao", "Đánh giá sự tập trung trong cụm và phân tách giữa các cụm."],
  ["DBI", "Càng thấp", "Tỷ lệ độ phân tán trong cụm so với khoảng cách giữa các cụm."],
  ["ARI / Jaccard / RI", "Càng cao", "So sánh nhãn phân cụm với nhãn thật nếu dữ liệu có nhãn."],
  ["Accuracy", "Càng cao", "Ghép tên cụm với nhãn thật bằng thuật toán Hungarian trước khi tính độ chính xác."],
];

export function TheoryDrawer({ open, onClose }: TheoryDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={dialogRef} onCancel={onClose} aria-labelledby="theory-title"
      className="fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-full max-w-2xl overflow-y-auto border-l border-slate-200 bg-white p-5 text-sm leading-relaxed text-slate-700 backdrop:bg-slate-900/35 sm:p-6">
      <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <h2 id="theory-title" className="text-lg font-bold text-slate-900">Công thức &amp; Chỉ số</h2>
        <button type="button" onClick={onClose} aria-label="Đóng bảng lý thuyết"
          className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100"><X className="h-5 w-5" /></button>
      </div>
      <div className="mt-5 space-y-6">
        <section className="space-y-2">
          <h3 className="text-base font-semibold text-slate-900">K-Means thường</h3>
          <p>Mỗi điểm được gán vào tâm gần nhất. Tâm mới là trung bình các điểm trong cụm. Độ thuộc chỉ có giá trị 0 hoặc 1.</p>
          <p className="font-mono-num">J = Σᵢ Σⱼ uᵢⱼ ‖xᵢ − vⱼ‖²</p>
        </section>
        <section className="space-y-2">
          <h3 className="text-base font-semibold text-slate-900">sSFCM và sàn độ thuộc ū</h3>
          <p>Với m &gt; 1, thuật toán giữ sàn ū và phân phối phần còn lại theo khoảng cách đến tâm. Tổng độ thuộc của mỗi điểm bằng 1; tổng sàn không được vượt quá 1.</p>
          <p className="font-mono-num">qᵢⱼ ∝ (‖xᵢ − vⱼ‖²)^(−1/(m−1))</p>
          <p className="font-mono-num">uᵢⱼ = ūᵢⱼ + (1 − Σₗ ūᵢₗ) qᵢⱼ</p>
          <p>Tâm được tính bằng trung bình có trọng số (uᵢⱼ − ūᵢⱼ)^m. Hệ số m càng lớn, độ thuộc càng mờ với các khoảng cách dương cố định.</p>
          <p><strong>Khi không có ràng buộc, ū = 0:</strong> sSFCM trở thành FCM chuẩn. Ứng dụng hiển thị chế độ FCM mà không cần chọn một thuật toán khác.</p>
          <p>Ví dụ: q = [0.2, 0.8], sàn [0.6, 0] → độ thuộc [0.68, 0.32].</p>
        </section>
        <section className="space-y-2">
          <h3 className="text-base font-semibold text-slate-900">Đọc kết quả mô phỏng</h3>
          <p>Thuật toán dừng khi tâm dịch chuyển không quá ε hoặc đạt số vòng lặp tối đa. Mỗi vòng lưu độ thuộc, tâm, hàm mục tiêu và các chỉ số đánh giá.</p>
          <p>Các chỉ số dùng nhãn cứng lấy từ cụm có độ thuộc lớn nhất. Mức thỏa mãn giám sát yêu cầu cả sàn độ thuộc được giữ và nhãn cứng khớp cụm giám sát.</p>
          <p>Với dữ liệu nhiều chiều, PCA 2D phục vụ hiển thị; phép phân cụm vẫn chạy trong không gian đặc trưng đã chọn chuẩn hóa.</p>
        </section>
        <section className="space-y-3">
          <h3 className="text-base font-semibold text-slate-900">Chỉ số đánh giá</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-slate-200"><tr><th className="py-2 pr-3">Chỉ số</th><th className="py-2 pr-3">Hướng tốt</th><th className="py-2">Ý nghĩa</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{METRICS.map(([name, direction, description]) => (
                <tr key={name}><td className="py-2 pr-3 font-medium">{name}</td><td className="py-2 pr-3 whitespace-nowrap">{direction}</td><td className="py-2">{description}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      </div>
    </dialog>
  );
}
