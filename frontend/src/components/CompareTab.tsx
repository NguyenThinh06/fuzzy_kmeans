import React, { useMemo, useState } from "react";
import { Download, Play, RotateCcw } from "lucide-react";
import { runCompareApi } from "../api";
import type {
  AlgorithmMeta,
  AlgorithmParams,
  CompareResponse,
  ConstraintState,
  DatasetData,
} from "../types";
import { ScatterCanvas } from "./ScatterCanvas";

interface CompareTabProps {
  dataset: DatasetData | null;
  algorithmsMeta: AlgorithmMeta[];
  nClusters: number;
  scaleMode: string;
  initMethod: string;
  seed: number;
  params: AlgorithmParams;
  constraints: ConstraintState;
}

export const CompareTab: React.FC<CompareTabProps> = ({
  dataset,
  algorithmsMeta,
  nClusters,
  scaleMode,
  initMethod,
  seed,
  params,
  constraints,
}) => {
  const [selectedAlgs, setSelectedAlgs] = useState<string[]>([
    "FCM",
    "sSFCM",
    "eSFCM",
    "PC-FCM",
  ]);
  const [compareData, setCompareData] = useState<CompareResponse | null>(null);
  const [syncStep, setSyncStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAlg = (id: string) => {
    setSelectedAlgs((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  };

  const handleRunCompare = async () => {
    if (!dataset) return;
    setLoading(true);
    setError(null);
    try {
      const res = await runCompareApi({
        dataset,
        algorithms: selectedAlgs,
        n_clusters: nClusters,
        scale_mode: scaleMode,
        init_method: initMethod === "custom" ? "kmeans++" : initMethod,
        seed,
        params,
        constraints,
      });
      setCompareData(res);
      const maxSteps = Math.max(
        0,
        ...res.runs.map((r) => Math.max(0, r.snapshots.length - 1))
      );
      setSyncStep(maxSteps);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể chạy so sánh.");
    } finally {
      setLoading(false);
    }
  };

  const maxStep = useMemo(() => {
    if (!compareData) return 0;
    return Math.max(
      0,
      ...compareData.runs.map((r) => Math.max(0, r.snapshots.length - 1))
    );
  }, [compareData]);

  const bestValues = useMemo(() => {
    if (!compareData || compareData.runs.length === 0) return {};
    const extract = (key: string, group: "internal" | "external") =>
      compareData.runs.map((r) => {
        const last = r.snapshots[r.snapshots.length - 1];
        return group === "internal"
          ? last.internal_metrics[key]
          : last.external_metrics[key];
      });

    const out: Record<string, number> = {};
    for (const k of ["SSWC", "PBM", "VRC"]) {
      const vals = extract(k, "internal").filter((v) => v !== undefined);
      if (vals.length) out[k] = Math.max(...vals);
    }
    const dbiVals = extract("DBI", "internal").filter((v) => v !== undefined);
    if (dbiVals.length) out["DBI"] = Math.min(...dbiVals);

    for (const k of ["ARI", "Jaccard", "RI", "Accuracy"]) {
      const vals = extract(k, "external").filter((v) => v !== undefined);
      if (vals.length) out[k] = Math.max(...vals);
    }
    return out;
  }, [compareData]);

  const exportCsv = () => {
    if (!compareData) return;
    const headers = [
      "Thuật toán",
      "Số vòng lặp",
      "Hội tụ",
      "J cuối",
      "Thỏa mãn ràng buộc (%)",
      "SSWC",
      "ASSWC",
      "PBM",
      "VRC",
      "DBI",
      "ARI",
      "Jaccard",
      "RI",
      "Accuracy",
    ];
    const lines = [headers.join(",")];
    for (const run of compareData.runs) {
      const last = run.snapshots[run.snapshots.length - 1];
      lines.push(
        [
          `"${run.algorithm}"`,
          run.iterations_run,
          run.converged ? "Co" : "Khong",
          last.objective,
          (last.constraint_stats.satisfaction_rate * 100).toFixed(1),
          last.internal_metrics.SSWC ?? "",
          last.internal_metrics.ASSWC ?? "",
          last.internal_metrics.PBM ?? "",
          last.internal_metrics.VRC ?? "",
          last.internal_metrics.DBI ?? "",
          last.external_metrics.ARI ?? "",
          last.external_metrics.Jaccard ?? "",
          last.external_metrics.RI ?? "",
          last.external_metrics.Accuracy ?? "",
        ].join(",")
      );
    }
    const blob = new Blob(["\uFEFF" + lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `so_sanh_${compareData.dataset_id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Thanh chọn thuật toán so sánh */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Chọn 2–4 thuật toán chạy đối đầu trên cùng điểm khởi tạo V⁽⁰⁾ và tập ràng buộc
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Bộ dữ liệu: <strong>{dataset?.name ?? "—"}</strong> · k = {nClusters} · Seed ={" "}
              <span className="font-mono-num">{seed}</span> · Ràng buộc hiện có:{" "}
              {constraints.u_bar_entries.length} ū, {constraints.monitored_entries.length} giám sát,{" "}
              {constraints.must_link.length} ML, {constraints.cannot_link.length} CL
            </p>
          </div>
          <div className="flex items-center gap-2">
            {compareData && (
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Xuất CSV
              </button>
            )}
            <button
              type="button"
              onClick={handleRunCompare}
              disabled={loading || !dataset}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {loading ? "Đang chạy..." : "Chạy so sánh"}
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {algorithmsMeta.map((alg) => {
            const active = selectedAlgs.includes(alg.id);
            return (
              <button
                key={alg.id}
                type="button"
                onClick={() => toggleAlg(alg.id)}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "border-blue-600 bg-blue-50 text-blue-800"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {alg.id}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}
      </div>

      {!compareData ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Chọn các thuật toán phía trên và nhấn <strong>Chạy so sánh</strong> để xem song song
          sự khác biệt về vị trí tâm cụm (ví dụ sSFCM vs eSFCM) và độ chính xác.
        </div>
      ) : (
        <>
          {/* Thanh kéo đồng bộ vòng lặp */}
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-2.5">
            <span className="text-xs font-medium text-slate-700">
              Đồng bộ bước lặp:
            </span>
            <button
              type="button"
              onClick={() => setSyncStep(0)}
              className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
              title="Về vòng 1"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <input
              type="range"
              min={0}
              max={maxStep}
              value={syncStep}
              onChange={(e) => setSyncStep(Number(e.target.value))}
              className="flex-1 min-w-40"
            />
            <span className="font-mono-num text-xs font-semibold text-slate-800">
              Bước {syncStep + 1} / {maxStep + 1}
            </span>
          </div>

          {/* Lưới các canvas thu nhỏ */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {compareData.runs.map((run) => {
              const clampedIdx = Math.min(syncStep, run.snapshots.length - 1);
              const snap = run.snapshots[clampedIdx];
              return (
                <div
                  key={run.algorithm}
                  className="rounded-lg border border-slate-200 bg-white p-3 shadow-2xs"
                >
                  <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2">
                    <div>
                      <span className="text-sm font-bold text-slate-900">
                        {run.algorithm}
                      </span>
                      <span className="ml-2 text-xs text-slate-500 font-mono-num">
                        (Hội tụ sau {run.iterations_run} vòng)
                      </span>
                    </div>
                    <div className="text-xs font-mono-num text-slate-600">
                      J = {snap.objective.toFixed(3)}
                    </div>
                  </div>

                  <div className="h-60">
                    <ScatterCanvas
                      points2d={run.points_2d}
                      trueLabelIndices={run.true_label_indices}
                      simulation={run}
                      currentStep={clampedIdx}
                      constraints={constraints}
                      toolMode="inspect"
                      selectedPoint={null}
                      pendingPairStart={null}
                      customCenters2d={[]}
                      showTrajectories={true}
                      showContour={true}
                      showPairwise={true}
                      showPointIds={false}
                      compact={true}
                      height={240}
                    />
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs font-mono-num text-slate-600">
                    <span>
                      SSWC: <strong>{snap.internal_metrics.SSWC?.toFixed(4) ?? "—"}</strong>
                    </span>
                    <span>
                      DBI: <strong>{snap.internal_metrics.DBI?.toFixed(4) ?? "—"}</strong>
                    </span>
                    {snap.external_metrics.ARI !== undefined && (
                      <span>
                        ARI: <strong className="text-blue-700">{snap.external_metrics.ARI.toFixed(4)}</strong>
                      </span>
                    )}
                    {snap.constraint_stats.total > 0 && (
                      <span>
                        Ràng buộc:{" "}
                        <strong className="text-emerald-700">
                          {(snap.constraint_stats.satisfaction_rate * 100).toFixed(0)}%
                        </strong>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bảng tổng kết so sánh */}
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-2xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Thuật toán</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Vòng lặp</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Hàm mục tiêu J</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Thỏa mãn RB</th>
                  <th className="px-3 py-2.5 font-semibold text-right">SSWC ↑</th>
                  <th className="px-3 py-2.5 font-semibold text-right">PBM ↑</th>
                  <th className="px-3 py-2.5 font-semibold text-right">VRC ↑</th>
                  <th className="px-3 py-2.5 font-semibold text-right">DBI ↓</th>
                  <th className="px-3 py-2.5 font-semibold text-right">ARI ↑</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Jaccard ↑</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Accuracy ↑</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono-num">
                {compareData.runs.map((run) => {
                  const last = run.snapshots[run.snapshots.length - 1];
                  const cellClass = (val: number | undefined, key: string) =>
                    val !== undefined && bestValues[key] === val
                      ? "font-bold text-blue-700 bg-blue-50/50"
                      : "text-slate-700";

                  return (
                    <tr key={run.algorithm} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 font-sans font-semibold text-slate-900">
                        {run.algorithm}
                      </td>
                      <td className="px-3 py-2 text-right">{run.iterations_run}</td>
                      <td className="px-3 py-2 text-right">{last.objective.toFixed(3)}</td>
                      <td className="px-3 py-2 text-right">
                        {last.constraint_stats.total > 0
                          ? `${(last.constraint_stats.satisfaction_rate * 100).toFixed(0)}%`
                          : "—"}
                      </td>
                      <td className={`px-3 py-2 text-right ${cellClass(last.internal_metrics.SSWC, "SSWC")}`}>
                        {last.internal_metrics.SSWC?.toFixed(4) ?? "—"}
                      </td>
                      <td className={`px-3 py-2 text-right ${cellClass(last.internal_metrics.PBM, "PBM")}`}>
                        {last.internal_metrics.PBM?.toFixed(3) ?? "—"}
                      </td>
                      <td className={`px-3 py-2 text-right ${cellClass(last.internal_metrics.VRC, "VRC")}`}>
                        {last.internal_metrics.VRC?.toFixed(2) ?? "—"}
                      </td>
                      <td className={`px-3 py-2 text-right ${cellClass(last.internal_metrics.DBI, "DBI")}`}>
                        {last.internal_metrics.DBI?.toFixed(4) ?? "—"}
                      </td>
                      <td className={`px-3 py-2 text-right ${cellClass(last.external_metrics.ARI, "ARI")}`}>
                        {last.external_metrics.ARI?.toFixed(4) ?? "—"}
                      </td>
                      <td className={`px-3 py-2 text-right ${cellClass(last.external_metrics.Jaccard, "Jaccard")}`}>
                        {last.external_metrics.Jaccard?.toFixed(4) ?? "—"}
                      </td>
                      <td className={`px-3 py-2 text-right ${cellClass(last.external_metrics.Accuracy, "Accuracy")}`}>
                        {last.external_metrics.Accuracy !== undefined
                          ? `${(last.external_metrics.Accuracy * 100).toFixed(1)}%`
                          : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
