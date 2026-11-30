import React from "react";
import { X } from "lucide-react";

interface TheoryDrawerProps {
  open: boolean;
  onClose: () => void;
}

export const TheoryDrawer: React.FC<TheoryDrawerProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-[1px]">
      <div className="h-full w-full max-w-2xl overflow-y-auto bg-white shadow-2xl border-l border-slate-200 p-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Cơ sở Toán học & Hướng dẫn Đọc Chỉ số
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tổng hợp từ Yasunori (2009), Khang et al. (2020–2021) và Vendramin et al. (2010)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            aria-label="Đóng bảng lý thuyết"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-6 text-sm text-slate-700 leading-relaxed">
          <section>
            <h3 className="font-semibold text-slate-900 text-base">
              1. Nhánh Ràng buộc Độ thuộc Giám sát (Yasunori et al., 2009)
            </h3>
            <div className="mt-2 space-y-2 rounded-lg bg-slate-50 p-3.5 border border-slate-200">
              <p>
                <strong>sSFCM (m &gt; 1):</strong> Giữ phần độ thuộc giám sát{" "}
                <code className="font-mono-num text-blue-700">ū_ki</code> và phân bổ phần dư{" "}
                <code className="font-mono-num">(1 - Σ ū_kj)</code> theo tỷ lệ nghịch khoảng cách. Tâm cụm{" "}
                <code className="font-mono-num">v_i</code> dùng trọng số{" "}
                <code className="font-mono-num">|u_ki - ū_ki|^m</code> nên tâm bị kéo dịch phụ thuộc vào{" "}
                <code className="font-mono-num">ū</code>.
              </p>
              <p>
                <strong>sSFCM (m = 1):</strong> Biến thể cứng (HCM bán giám sát) — toàn bộ phần dư được cộng cho cụm gần tâm nhất.
              </p>
              <p>
                <strong>eSFCM (Entropy):</strong> Phân bổ phần dư theo hàm Softmax{" "}
                <code className="font-mono-num">exp(-λ · ||x_k - v_i||²)</code>; tâm cụm dùng trực tiếp{" "}
                <code className="font-mono-num">u_ki</code> nên độ dịch tâm khác với sSFCM. Lưu ý tham số{" "}
                <code className="font-mono-num">λ</code> phụ thuộc vào thang đo dữ liệu (nếu bật Min-Max [0,1] nên tăng λ lên 5–15).
              </p>
            </div>
          </section>

          <section>
            <h3 className="font-semibold text-slate-900 text-base">
              2. Nhánh Đa hệ số mờ hóa (Khóa trước — Khang et al., 2020–2021)
            </h3>
            <div className="mt-2 space-y-2 rounded-lg bg-slate-50 p-3.5 border border-slate-200">
              <p>
                <strong>MC-FCM:</strong> Mỗi điểm dữ liệu có một hệ số mờ riêng{" "}
                <code className="font-mono-num">m_i ∈ [mL, mU]</code> tính từ tổng khoảng cách tới{" "}
                <code className="font-mono-num">⌊N/c⌋</code> láng giềng gần nhất. Điểm ở vùng thưa/nhiễu nhận{" "}
                <code className="font-mono-num">m_i</code> lớn hơn để giảm tác động kéo lệch tâm.
              </p>
              <p>
                <strong>sSMC-FCM:</strong> Các phần tử giám sát được gán hệ số mờ cao hơn{" "}
                <code className="font-mono-num">M' &gt; M</code> tại cụm đúng, giải phương trình Lagrange phi tuyến{" "}
                <code className="font-mono-num">x / (x + a)^b = c</code> để kéo độ thuộc lên trên ngưỡng tin cậy α.
              </p>
            </div>
          </section>

          <section>
            <h3 className="font-semibold text-slate-900 text-base">
              3. Nhánh Ràng buộc Cặp điểm (PC-FCM)
            </h3>
            <div className="mt-2 space-y-2 rounded-lg bg-slate-50 p-3.5 border border-slate-200">
              <p>
                Áp dụng hai loại ràng buộc trực quan giữa cặp điểm bất kỳ mà không cần biết trước tên cụm:
              </p>
              <ul className="list-disc pl-5 space-y-1">
                <li>
                  <span className="font-medium text-emerald-700">Must-Link (ML):</span> Phạt khi hai điểm phân vào cụm khác nhau:{" "}
                  <code className="font-mono-num">α_ML · (1 - u_k · u_l)</code>.
                </li>
                <li>
                  <span className="font-medium text-red-700">Cannot-Link (CL):</span> Phạt khi hai điểm rơi vào cùng cụm:{" "}
                  <code className="font-mono-num">α_CL · (u_k · u_l)</code>.
                </li>
              </ul>
              <p className="text-xs text-slate-600">
                Ứng dụng giải bài toán tối ưu lồi trên đơn hình xác suất tại mỗi điểm để đảm bảo{" "}
                <code className="font-mono-num">u_ki ∈ [0, 1]</code> và hàm mục tiêu giảm đơn điệu qua từng bước.
              </p>
            </div>
          </section>

          <section>
            <h3 className="font-semibold text-slate-900 text-base">
              4. Hệ thống Đánh giá Hiệu năng (Vendramin et al., 2010)
            </h3>
            <div className="mt-2 overflow-hidden rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 text-slate-700">
                  <tr>
                    <th className="px-3 py-2">Chỉ số</th>
                    <th className="px-3 py-2">Hướng tốt</th>
                    <th className="px-3 py-2">Độ phức tạp & Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="px-3 py-2 font-medium">SSWC / ASSWC</td>
                    <td className="px-3 py-2 text-emerald-700 font-semibold">Càng cao ↑</td>
                    <td className="px-3 py-2">O(nNk) — Silhouette rút gọn theo tâm cụm; nhanh và bền vững nhất qua mọi kịch bản.</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-medium">SWC / ASWC</td>
                    <td className="px-3 py-2 text-emerald-700 font-semibold">Càng cao ↑</td>
                    <td className="px-3 py-2">O(nN²) — Silhouette đầy đủ theo từng cặp điểm.</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-medium">PBM</td>
                    <td className="px-3 py-2 text-emerald-700 font-semibold">Càng cao ↑</td>
                    <td className="px-3 py-2">O(n(N+k²)) — Rất chính xác khi số cụm nhỏ đến vừa.</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-medium">VRC (Calinski–Harabasz)</td>
                    <td className="px-3 py-2 text-emerald-700 font-semibold">Càng cao ↑</td>
                    <td className="px-3 py-2">O(nN) — Tỷ số phương sai liên cụm / nội cụm.</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-medium">DBI (Davies–Bouldin)</td>
                    <td className="px-3 py-2 text-amber-700 font-semibold">Càng thấp ↓</td>
                    <td className="px-3 py-2">O(n(N+k²)) — Tốt nhất ở dữ liệu ít chiều và ít cụm.</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-medium">ARI / Jaccard / RI</td>
                    <td className="px-3 py-2 text-emerald-700 font-semibold">Càng cao ↑ (max 1)</td>
                    <td className="px-3 py-2">Chỉ số ngoại bộ dùng nhãn thật; ARI và Jaccard khách quan hơn RI.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
