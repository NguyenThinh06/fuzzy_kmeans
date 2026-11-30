import React, { useState } from "react";
import { Activity, BarChart3 } from "lucide-react";
import { runKSweepApi, runSensitivityApi } from "../api";
import type {
  AlgorithmMeta,
  AlgorithmParams,
  ConstraintState,
  DatasetData,
  KSweepResponse,
  SensitivityResponse,
} from "../types";
import { LineChartSvg } from "./LineChartSvg";

interface BenchmarkTabProps {
  dataset: DatasetData | null;
  algorithmsMeta: AlgorithmMeta[];
  algorithm: string;
  nClusters: number;
  scaleMode: string;
  initMethod: string;
  seed: number;
  params: AlgorithmParams;
  constraints: ConstraintState;
}

const SWEEP_OPTIONS: {
  id: string;
  label: string;
  values: number[];
  hint: string;
}[] = [
  {
    id: "u_bar_scale",
    label: "Độ tin cậy ū (sSFCM / eSFCM)",
    values: [0.0, 0.2, 0.4, 0.6, 0.8, 1.0],
    hint: "Thay đổi mức ū trên các điểm đang gắn ràng buộc.",
  },
  {
    id: "supervised_rate",
    label: "Tỷ lệ phần trăm giám sát (%)",
    values: [0, 5, 10, 20, 30, 50],
    hint: "Sinh tự động tỷ lệ giám sát tăng dần (cần tập dữ liệu có nhãn thật).",
  },
  {
    id: "m",
    label: "Hệ số mờ hóa m",
    values: [1.2, 1.5, 2.0, 2.5, 3.0, 4.0],
    hint: "Khảo sát độ nhạy của hệ số mờ hóa m (FCM, sSFCM, PC-FCM).",
  },
  {
    id: "lam",
    label: "Tham số entropy λ (eSFCM)",
    values: [0.05, 0.1, 0.5, 1.0, 5.0, 10.0],
    hint: "Khảo sát độ dốc hàm Softmax trong eSFCM.",
  },
  {
    id: "M1",
    label: "Hệ số mờ giám sát M' (sSMC-FCM)",
    values: [2.5, 3.5, 5.0, 7.0, 10.0],
    hint: "Mức tăng hệ số mờ cho các phần tử giám sát trong sSMC-FCM.",
  },
  {
    id: "ml_weight",
    label: "Trọng số Must-Link (PC-FCM)",
    values: [0.0, 0.5, 1.0, 2.0, 4.0, 8.0],
    hint: "Mức phạt khi cặp Must-Link bị tách cụm.",
  },
  {
    id: "cl_weight",
    label: "Trọng số Cannot-Link (PC-FCM)",
    values: [0.0, 0.5, 1.0, 2.0, 4.0, 8.0],
    hint: "Mức phạt khi cặp Cannot-Link bị gộp chung cụm.",
  },
];

export const BenchmarkTab: React.FC<BenchmarkTabProps> = ({
  dataset,
  algorithmsMeta,
  algorithm,
  nClusters,
  scaleMode,
  initMethod,
  seed,
  params,
  constraints,
}) => {
  const [kMin, setKMin] = useState(2);
  const [kMax, setKMax] = useState(8);
  const [kSweepAlg, setKSweepAlg] = useState("FCM");
  const [kResult, setKResult] = useState<KSweepResponse | null>(null);
  const [kLoading, setKLoading] = useState(false);

  const [sensAlg, setSensAlg] = useState(algorithm);
  const [sweepParam, setSweepParam] = useState("u_bar_scale");
  const [sensResult, setSensResult] = useState<SensitivityResponse | null>(null);
  const [sensLoading, setSensLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleKSweep = async () => {
    if (!dataset) return;
    setKLoading(true);
    setError(null);
    try {
      const res = await runKSweepApi({
        dataset,
        algorithm: kSweepAlg,
        scale_mode: scaleMode,
        k_min: kMin,
        k_max: kMax,
        seed,
        params,
        constraints,
      });
      setKResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi chạy quét số cụm k.");
    } finally {
      setKLoading(false);
    }
  };

  const handleSensitivity = async () => {
    if (!dataset) return;
    const spec = SWEEP_OPTIONS.find((s) => s.id === sweepParam) || SWEEP_OPTIONS[0];
    setSensLoading(true);
    setError(null);
    try {
      const res = await runSensitivityApi({
        dataset,
        algorithm: sensAlg,
        n_clusters: nClusters,
        scale_mode: scaleMode,
        init_method: initMethod === "custom" ? "kmeans++" : initMethod,
        seed,
        sweep_param: spec.id,
        sweep_values: spec.values,
        params,
        constraints,
      });
      setSensResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi phân tích độ nhạy.");
    } finally {
      setSensLoading(false);
    }
  };

  const bestKByMetric = (metric: string, minimize = false) => {
    if (!kResult || kResult.records.length === 0) return "—";
    const sorted = [...kResult.records].sort((a, b) =>
      minimize
        ? a.internal[metric] - b.internal[metric]
        : b.internal[metric] - a.internal[metric]
    );
    return `k = ${sorted[0].k}`;
  };

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Phần A: Quét số cụm k theo Vendramin 2010 */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-blue-700" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Kiểm định Chỉ số Đánh giá qua Quét số cụm k (Vendramin et al., 2010)
              </h2>
              <p className="text-xs text-slate-500">
                So sánh đường cong các chỉ số nội bộ (SSWC, PBM, VRC, -DBI) với chỉ số ngoại bộ
                (ARI, Jaccard) và tính tương quan Pearson trên bộ{" "}
                <strong>{dataset?.name ?? "—"}</strong>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={kSweepAlg}
              onChange={(e) => setKSweepAlg(e.target.value)}
              className="rounded border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            >
              <option value="FCM">FCM</option>
              <option value="HCM">HCM</option>
              <option value="MC-FCM">MC-FCM</option>
              <option value="PC-FCM">PC-FCM (giữ ML/CL)</option>
            </select>
            <label className="flex items-center gap-1 text-slate-600">
              k từ
              <input
                type="number"
                min={2}
                max={12}
                value={kMin}
                onChange={(e) => setKMin(Number(e.target.value))}
                className="w-12 rounded border border-slate-300 px-1.5 py-1 font-mono-num"
              />
            </label>
            <label className="flex items-center gap-1 text-slate-600">
              đến
              <input
                type="number"
                min={3}
                max={18}
                value={kMax}
                onChange={(e) => setKMax(Number(e.target.value))}
                className="w-12 rounded border border-slate-300 px-1.5 py-1 font-mono-num"
              />
            </label>
            <button
              type="button"
              onClick={handleKSweep}
              disabled={kLoading || !dataset}
              className="rounded-md bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {kLoading ? "Đang quét..." : "Chạy quét k"}
            </button>
          </div>
        </div>

        {!kResult ? (
          <div className="rounded-md border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
            Nhấn <strong>Chạy quét k</strong> để dựng biểu đồ biến thiên các chỉ số theo số cụm
            (tương tự Hình 6 &amp; Hình 8 trong bài báo 2010).
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 space-y-3">
              <div className="rounded-md border border-slate-200 p-3">
                <div className="mb-1 text-xs font-semibold text-slate-700">
                  Biểu đồ chuẩn hóa [0, 1] các chỉ số theo số cụm k
                </div>
                <LineChartSvg
                  xValues={kResult.records.map((r) => `k=${r.k}`)}
                  normalizeToUnit={true}
                  xLabel="Số cụm k"
                  height={210}
                  series={[
                    {
                      id: "SSWC",
                      label: "SSWC",
                      color: "#2563eb",
                      values: kResult.records.map((r) => r.internal.SSWC ?? 0),
                    },
                    {
                      id: "PBM",
                      label: "PBM",
                      color: "#059669",
                      values: kResult.records.map((r) => r.internal.PBM ?? 0),
                    },
                    {
                      id: "VRC",
                      label: "VRC",
                      color: "#d97706",
                      values: kResult.records.map((r) => r.internal.VRC ?? 0),
                    },
                    {
                      id: "DBI",
                      label: "DBI (càng thấp càng tốt)",
                      color: "#dc2626",
                      values: kResult.records.map((r) => r.internal.DBI ?? 0),
                      dashed: true,
                    },
                    ...(kResult.records[0]?.external.ARI !== undefined
                      ? [
                          {
                            id: "ARI",
                            label: "ARI (Ngoại bộ chuẩn)",
                            color: "#0f172a",
                            values: kResult.records.map((r) => r.external.ARI ?? 0),
                          },
                        ]
                      : []),
                  ]}
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                  <div className="text-slate-500">Gợi ý theo SSWC</div>
                  <div className="mt-0.5 font-mono-num text-sm font-bold text-blue-700">
                    {bestKByMetric("SSWC")}
                  </div>
                </div>
                <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                  <div className="text-slate-500">Gợi ý theo PBM</div>
                  <div className="mt-0.5 font-mono-num text-sm font-bold text-emerald-700">
                    {bestKByMetric("PBM")}
                  </div>
                </div>
                <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                  <div className="text-slate-500">Gợi ý theo VRC</div>
                  <div className="mt-0.5 font-mono-num text-sm font-bold text-amber-700">
                    {bestKByMetric("VRC")}
                  </div>
                </div>
                <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                  <div className="text-slate-500">Gợi ý theo DBI</div>
                  <div className="mt-0.5 font-mono-num text-sm font-bold text-red-700">
                    {bestKByMetric("DBI", true)}
                  </div>
                </div>
              </div>
            </div>

            {/* Bảng tương quan Pearson với ARI / Jaccard */}
            <div className="rounded-md border border-slate-200 p-3">
              <div className="text-xs font-semibold text-slate-800 mb-1">
                Tương quan Pearson với Chỉ số Ngoại bộ
              </div>
              <p className="text-[11px] text-slate-500 mb-2">
                Theo Vendramin (2010): chỉ số nội bộ nào có tương quan gần +1 với ARI và Jaccard
                thì phản ánh đúng chất lượng phân cụm nhất (DBI đã đảo dấu).
              </p>

              {Object.keys(kResult.correlations).length === 0 ? (
                <div className="text-xs text-slate-400 py-4 text-center">
                  Cần bộ dữ liệu có nhãn thật và ít nhất 3 giá trị k.
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-1.5 text-left">Chỉ số nội bộ</th>
                      <th className="py-1.5 text-right">r(ARI)</th>
                      <th className="py-1.5 text-right">r(Jaccard)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono-num">
                    {["SSWC", "ASSWC", "SWC", "ASWC", "PBM", "VRC", "DBI"].map((name) => {
                      const rAri = kResult.correlations.ARI?.[name] ?? 0;
                      const rJac = kResult.correlations.Jaccard?.[name] ?? 0;
                      return (
                        <tr key={name}>
                          <td className="py-1.5 font-sans font-medium text-slate-800">
                            {name === "DBI" ? "-DBI" : name}
                          </td>
                          <td
                            className={`py-1.5 text-right font-semibold ${
                              rAri >= 0.7 ? "text-emerald-700" : "text-slate-700"
                            }`}
                          >
                            {rAri.toFixed(3)}
                          </td>
                          <td
                            className={`py-1.5 text-right font-semibold ${
                              rJac >= 0.7 ? "text-emerald-700" : "text-slate-700"
                            }`}
                          >
                            {rJac.toFixed(3)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Phần B: Phân tích độ nhạy tham số */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-emerald-700" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Phân tích Độ nhạy Tham số &amp; Cường độ Ràng buộc
              </h2>
              <p className="text-xs text-slate-500">
                {SWEEP_OPTIONS.find((s) => s.id === sweepParam)?.hint}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={sensAlg}
              onChange={(e) => setSensAlg(e.target.value)}
              className="rounded border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            >
              {algorithmsMeta.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.id}
                </option>
              ))}
            </select>
            <select
              value={sweepParam}
              onChange={(e) => setSweepParam(e.target.value)}
              className="rounded border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            >
              {SWEEP_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleSensitivity}
              disabled={sensLoading || !dataset}
              className="rounded-md bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {sensLoading ? "Đang chạy..." : "Phân tích độ nhạy"}
            </button>
          </div>
        </div>

        {!sensResult ? (
          <div className="rounded-md border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
            Chọn thuật toán và tham số muốn khảo sát (ví dụ độ tin cậy{" "}
            <code className="font-mono-num">ū</code>, tỷ lệ giám sát %, hoặc trọng số ML/CL), rồi
            nhấn <strong>Phân tích độ nhạy</strong>.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-md border border-slate-200 p-3">
              <div className="mb-1 text-xs font-semibold text-slate-700">
                Biến thiên chất lượng phân cụm ({sensResult.algorithm})
              </div>
              <LineChartSvg
                xValues={sensResult.points.map((p) => p.value)}
                xLabel={sweepParam}
                height={200}
                series={[
                  {
                    id: "SSWC",
                    label: "SSWC",
                    color: "#2563eb",
                    values: sensResult.points.map((p) => p.internal.SSWC ?? 0),
                  },
                  ...(sensResult.points[0]?.external.ARI !== undefined
                    ? [
                        {
                          id: "ARI",
                          label: "ARI",
                          color: "#059669",
                          values: sensResult.points.map((p) => p.external.ARI ?? 0),
                        },
                        {
                          id: "Accuracy",
                          label: "Accuracy",
                          color: "#d97706",
                          values: sensResult.points.map((p) => p.external.Accuracy ?? 0),
                        },
                      ]
                    : []),
                  {
                    id: "Satisfaction",
                    label: "Thỏa mãn RB",
                    color: "#7c3aed",
                    values: sensResult.points.map((p) => p.satisfaction_rate),
                    dashed: true,
                  },
                ]}
              />
            </div>

            <div className="overflow-x-auto rounded-md border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-2.5 py-2">Giá trị</th>
                    <th className="px-2.5 py-2 text-right">Vòng lặp</th>
                    <th className="px-2.5 py-2 text-right">SSWC</th>
                    <th className="px-2.5 py-2 text-right">DBI</th>
                    <th className="px-2.5 py-2 text-right">ARI</th>
                    <th className="px-2.5 py-2 text-right">Accuracy</th>
                    <th className="px-2.5 py-2 text-right">Thỏa mãn RB</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono-num">
                  {sensResult.points.map((pt) => (
                    <tr key={pt.value}>
                      <td className="px-2.5 py-1.5 font-semibold text-slate-900">{pt.value}</td>
                      <td className="px-2.5 py-1.5 text-right">{pt.iterations}</td>
                      <td className="px-2.5 py-1.5 text-right">
                        {pt.internal.SSWC?.toFixed(4) ?? "—"}
                      </td>
                      <td className="px-2.5 py-1.5 text-right">
                        {pt.internal.DBI?.toFixed(4) ?? "—"}
                      </td>
                      <td className="px-2.5 py-1.5 text-right">
                        {pt.external.ARI?.toFixed(4) ?? "—"}
                      </td>
                      <td className="px-2.5 py-1.5 text-right">
                        {pt.external.Accuracy !== undefined
                          ? `${(pt.external.Accuracy * 100).toFixed(1)}%`
                          : "—"}
                      </td>
                      <td className="px-2.5 py-1.5 text-right">
                        {(pt.satisfaction_rate * 100).toFixed(0)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
