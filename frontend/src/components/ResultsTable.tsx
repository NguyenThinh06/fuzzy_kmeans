import { useMemo, type Dispatch, type SetStateAction } from "react";
import { Download } from "lucide-react";
import type { ConstraintState, DatasetData, SimulationResponse } from "../types";
import { getClusterColor } from "../types";
import { downloadCsv, toCsv } from "../matrix";
import { Pagination } from "./Pagination";

interface Props {
  dataset: DatasetData;
  simulation: SimulationResponse | null;
  currentStep: number;
  constraints: ConstraintState;
  selectedPoint: number | null;
  onSelectPoint: (point: number) => void;
  onViewPoint: () => void;
  view: ResultsView;
  onViewChange: Dispatch<SetStateAction<ResultsView>>;
}

export interface ResultsView { followPlayback: boolean; cluster: string; onlyConstrained: boolean; page: number; }
export const DEFAULT_RESULTS_VIEW: ResultsView = { followPlayback: false, cluster: "all", onlyConstrained: false, page: 0 };

export function ResultsTable({ dataset, simulation, currentStep, constraints, selectedPoint, onSelectPoint, onViewPoint, view, onViewChange }: Props) {
  const { followPlayback, cluster, onlyConstrained, page } = view;
  const setFollowPlayback = (value: boolean) => onViewChange((v) => ({ ...v, followPlayback: value }));
  const setCluster = (value: string) => onViewChange((v) => ({ ...v, cluster: value }));
  const setOnlyConstrained = (value: boolean) => onViewChange((v) => ({ ...v, onlyConstrained: value }));
  const setPage = (value: number) => onViewChange((v) => ({ ...v, page: value }));
  const snapshots = simulation?.snapshots ?? [];
  const snapshot = snapshots[followPlayback ? currentStep : snapshots.length - 1];
  const k = snapshot?.centers_raw.length ?? 0;
  const floors = useMemo(() => {
    const map = new Map<number, string[]>();
    for (const entry of constraints.u_bar_entries) {
      const row = map.get(entry.point_index) ?? [];
      row.push(`C${entry.cluster_index + 1} ≥ ${entry.value}`);
      map.set(entry.point_index, row);
    }
    return map;
  }, [constraints]);
  const rows = useMemo(() => dataset.points_raw.map((_, i) => i).filter((i) =>
    (cluster === "all" || snapshot?.hard_labels[i] === Number(cluster)) && (!onlyConstrained || floors.has(i))
  ), [dataset, cluster, snapshot, onlyConstrained, floors]);
  const pageSize = 25;
  const safePage = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1));
  const visible = rows.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const exportResults = () => {
    if (!snapshot) return;
    downloadCsv(`${dataset.dataset_id}-ket-qua-vong-${snapshot.iteration}.csv`, toCsv([
      ["point_id", ...dataset.feature_names, ...(dataset.true_labels ? ["true_label"] : []), "cluster", ...Array.from({ length: k }, (_, c) => `u_${c + 1}`), "constraints"],
      ...rows.map((i) => [i + 1, ...dataset.points_raw[i], ...(dataset.true_labels ? [dataset.true_labels[i]] : []), snapshot.hard_labels[i] + 1, ...snapshot.membership[i], floors.get(i)?.join("; ") ?? ""]),
    ]));
  };

  return (
    <section aria-labelledby="results-heading" className="min-w-0 rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 p-4">
        <div>
          <h2 id="results-heading" className="text-base font-bold text-slate-900">Bảng kết quả phân cụm</h2>
          <p className="mt-1 text-xs text-slate-600">
            {snapshot ? `${simulation?.algorithm} · Vòng ${snapshot.iteration}${followPlayback ? " đang xem" : " cuối cùng"}. Chọn ID để soi điểm trên đồ thị.` : "Dữ liệu gốc đang tải sẵn. Chạy mô phỏng để xem cụm và độ thuộc U."}
          </p>
          {!!dataset.source_table?.ignored_columns.length && <p className="mt-1 text-xs text-slate-600">Đang bỏ qua {dataset.source_table.ignored_columns.length} thuộc tính. Mở Chỉnh sửa dữ liệu để bật lại; bảng kết quả chỉ hiển thị thuộc tính dùng để phân cụm.</p>}
        </div>
        <div className="flex flex-wrap gap-2"><button type="button" className="data-button" disabled={selectedPoint === null} onClick={onViewPoint}>Xem trên đồ thị</button><button type="button" className="data-button" onClick={() => downloadCsv(`${dataset.dataset_id}-du-lieu.csv`, toCsv([
          [...(dataset.source_table?.feature_names ?? dataset.feature_names), ...(dataset.true_labels ? ["true_label"] : [])],
          ...(dataset.source_table?.points ?? dataset.points_raw).map((row, i) => [...row.map((cell, c) => typeof cell === "string" && !dataset.source_table?.ignored_columns.includes(c) ? Number(cell) : cell), ...(dataset.true_labels ? [dataset.true_labels[i]] : [])]),
        ]))}><Download size={14} />Tải dữ liệu CSV</button><button type="button" className="data-button" disabled={!snapshot} onClick={exportResults}><Download size={14} /> Tải kết quả CSV</button></div>
      </div>
      <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 px-4 py-3 text-xs">
        <label className="flex items-center gap-2">Cụm
          <select className="data-input" value={cluster} disabled={!snapshot} onChange={(e) => { setCluster(e.target.value); setPage(0); }}>
            <option value="all">Tất cả cụm</option>
            {Array.from({ length: k }, (_, c) => <option key={c} value={c}>Cụm {c + 1}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={onlyConstrained} onChange={(e) => { setOnlyConstrained(e.target.checked); setPage(0); }} />Chỉ điểm có ràng buộc</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={followPlayback} disabled={!snapshot} onChange={(e) => setFollowPlayback(e.target.checked)} />Theo vòng lặp đang xem</label>
        <span className="text-slate-600">CSV chứa toàn bộ {rows.length} điểm theo bộ lọc.</span>
      </div>
      <div className="data-table-region max-h-[520px] overflow-auto" tabIndex={0} role="region" aria-label="Bảng dữ liệu và kết quả phân cụm">
        <table className="data-table">
          <thead><tr><th scope="col" className="sticky left-0 z-20">ID điểm</th>
            {dataset.feature_names.map((name, i) => <th scope="col" key={i}>{name}</th>)}
            {dataset.true_labels && <th scope="col">Nhãn thật</th>}
            <th scope="col">Cụm được gán</th>
            {Array.from({ length: k }, (_, c) => <th scope="col" key={c}>U · Cụm {c + 1}</th>)}
            <th scope="col">Ràng buộc Ū</th>
          </tr></thead>
          <tbody>
            {visible.map((i) => <tr key={i} className={selectedPoint === i ? "bg-blue-50" : "hover:bg-slate-50"}>
              <th scope="row" className="sticky left-0 bg-inherit"><button type="button" aria-label={`Soi điểm ${i + 1}`} aria-pressed={selectedPoint === i} onClick={() => onSelectPoint(i)} className="rounded px-2 py-1 font-semibold text-blue-800 underline underline-offset-2">#{i + 1}</button></th>
              {dataset.points_raw[i].map((value, j) => <td className="tabular-nums" key={j}>{value}</td>)}
              {dataset.true_labels && <td>{dataset.true_labels[i]}</td>}
              <td>{snapshot ? <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ backgroundColor: getClusterColor(snapshot.hard_labels[i]) }} />Cụm {snapshot.hard_labels[i] + 1}</span> : "Chưa chạy"}</td>
              {snapshot?.membership[i].map((value, c) => <td className="tabular-nums" key={c}>{value.toFixed(5)}</td>)}
              <td>{floors.get(i)?.join("; ") ?? "—"}</td>
            </tr>)}
            {!visible.length && <tr><td colSpan={dataset.n_features + k + (dataset.true_labels ? 4 : 3)} className="py-8 text-center text-slate-600">Không có điểm phù hợp với bộ lọc.</td></tr>}
          </tbody>
        </table>
      </div>
      <Pagination page={safePage} count={rows.length} pageSize={pageSize} onChange={setPage} />
    </section>
  );
}
