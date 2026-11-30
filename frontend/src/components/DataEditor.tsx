import { useEffect, useMemo, useRef, useState } from "react";
import { validateDataset } from "../api";
import type { DatasetData } from "../types";
import { activeDataColumns, dataToDraft, validateDataDraft, type DataDraft } from "../workspace";
import { Trash2 } from "lucide-react";
import { Pagination } from "./Pagination";

interface Props {
  dataset: DatasetData;
  draft: DataDraft | null;
  onChange: (draft: DataDraft | null) => void;
  onApply: (data: DatasetData, structureChanged: boolean) => void | Promise<void>;
  page: number;
  onPageChange: (page: number) => void;
}

export function DataEditor({ dataset, draft, onChange, onApply, page, onPageChange: setPage }: Props) {
  const original = useMemo(() => dataToDraft(dataset), [dataset]);
  const value = draft ?? original;
  const latest = useRef(value);
  latest.current = value;
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pageSize = 20;
  const safePage = Math.min(page, Math.max(0, Math.ceil(value.points.length / pageSize) - 1));
  const update = (next: DataDraft) => { onChange(next); setError(""); };
  const ignored = value.ignoredColumns ?? [];
  const active = activeDataColumns(value);

  const deleteColumn = (column: number) => {
    update({ ...value,
      featureNames: value.featureNames.filter((_, c) => c !== column),
      points: value.points.map((row) => row.filter((_, c) => c !== column)),
      ignoredColumns: ignored.filter((c) => c !== column).map((c) => c > column ? c - 1 : c),
    });
  };

  return <section aria-label="Chỉnh sửa dữ liệu">
    <div className="space-y-3 p-4 text-sm">
      <p className="text-slate-600">Sửa thuộc tính và nhãn ngay trong bảng. ID theo thứ tự gốc, không đổi khi phân trang. Áp dụng sẽ xóa kết quả cũ; thêm/xóa điểm sẽ xóa ràng buộc để tránh gán nhầm.</p>
      <p className="text-slate-600"><strong>Bỏ qua</strong> giữ cột để bật lại sau, nhưng không đưa vào phân cụm. <strong>Xóa cột</strong> bỏ cột khỏi dữ liệu khi áp dụng. Luôn giữ ít nhất 1 thuộc tính.</p>
      <div className="flex flex-wrap items-center gap-3">
        <label>Tên dữ liệu<input className="data-input ml-2" value={value.name} onChange={(e) => update({ ...value, name: e.target.value })} maxLength={200} /></label>
        <button type="button" className="data-button" disabled={value.points.length >= 10000} onClick={() => {
          update({ ...value, structureChanged: true, points: [...value.points, value.featureNames.map(() => "")], labels: value.labels ? [...value.labels, ""] : null }); setPage(Math.floor(value.points.length / pageSize));
        }}>Thêm điểm</button>
        <span className="text-xs text-blue-800">{draft ? "Bản nháp chưa áp dụng" : "Đang xem dữ liệu gốc"}</span>
        <span role="status" className="text-xs text-slate-600">Đang dùng {active.length} / {value.featureNames.length} thuộc tính</span>
      </div>
      {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-red-800">{error}</p>}
    </div>
    <div className="data-table-region overflow-auto" role="region" aria-label="Bảng sửa dữ liệu" tabIndex={0}>
      <table className="data-table"><thead><tr><th scope="col">ID điểm</th>{value.featureNames.map((name, c) => <th scope="col" key={c}>
        <div className="space-y-2">
          <input aria-label={`Tên thuộc tính ${c + 1}`} className="data-input w-40" value={name} maxLength={200} onChange={(e) => update({ ...value, featureNames: value.featureNames.map((v, j) => j === c ? e.target.value : v) })} />
          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-1.5 text-xs font-normal"><input type="checkbox" aria-label={`Bỏ qua thuộc tính ${c + 1}`} checked={ignored.includes(c)} disabled={busy || (!ignored.includes(c) && active.length === 1)} onChange={(e) => update({ ...value, ignoredColumns: e.target.checked ? [...ignored, c] : ignored.filter((item) => item !== c) })} />Bỏ qua</label>
            <button type="button" className="data-button" aria-label={`Xóa thuộc tính ${c + 1}`} disabled={busy || value.featureNames.length === 1 || (!ignored.includes(c) && active.length === 1)} onClick={() => deleteColumn(c)}><Trash2 size={13} />Xóa cột</button>
          </div>
        </div>
      </th>)}{value.labels && <th scope="col">Nhãn thật</th>}<th scope="col">Thao tác</th></tr></thead>
        <tbody>{value.points.slice(safePage * pageSize, (safePage + 1) * pageSize).map((row, offset) => {
          const i = safePage * pageSize + offset;
          return <tr key={i}><th scope="row">#{i + 1}</th>{row.map((cell, c) => <td key={c} className={ignored.includes(c) ? "bg-slate-50" : ""}><input className="data-input w-28 disabled:text-slate-500" disabled={ignored.includes(c)} inputMode="decimal" aria-label={`Dữ liệu điểm ${i + 1}, cột ${c + 1}`} value={cell} maxLength={200} onChange={(e) => update({ ...value, points: value.points.map((r, ri) => ri === i ? r.map((v, ci) => ci === c ? e.target.value : v) : r) })} /></td>)}
            {value.labels && <td><input className="data-input w-40" aria-label={`Nhãn điểm ${i + 1}`} value={value.labels[i]} maxLength={200} onChange={(e) => update({ ...value, labels: value.labels!.map((v, ri) => ri === i ? e.target.value : v) })} /></td>}
            <td><button type="button" className="data-button" aria-label={`Xóa điểm ${i + 1}`} onClick={() => update({ ...value, structureChanged: true, points: value.points.filter((_, j) => j !== i), labels: value.labels?.filter((_, j) => j !== i) ?? null })}>Xóa điểm</button></td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <Pagination page={safePage} count={value.points.length} pageSize={pageSize} onChange={setPage} />
    <div className="dialog-actions flex flex-wrap justify-end gap-2">
      <button type="button" className="data-button" disabled={!draft || busy} onClick={() => { onChange(null); setError(""); }}>Hủy sửa dữ liệu</button>
      <button type="button" disabled={!draft || busy || !active.length} className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50" onClick={async () => {
        const message = validateDataDraft(value);
        if (message) { setError(message); return; }
        setBusy(true); setError("");
        try {
          const data = await validateDataset({ points: value.points.map((r) => active.map((c) => Number(r[c]))), true_labels: value.labels, feature_names: active.map((c) => value.featureNames[c]), name: value.name });
          if (!mounted.current || latest.current !== value) return;
          await onApply({ ...data, source_table: ignored.length ? { points: value.points.map((row) => [...row]), feature_names: [...value.featureNames], ignored_columns: [...ignored] } : undefined }, value.structureChanged);
        } catch (err) { setError((err as Error).message); }
        finally { setBusy(false); }
      }}>{busy ? "Đang kiểm tra…" : "Áp dụng dữ liệu"}</button>
    </div>
  </section>;
}
