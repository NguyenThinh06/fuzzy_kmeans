import { useMemo, useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import type { ConstraintState, DatasetData } from "../types";
import { downloadCsv, emptyMatrix, entriesToMatrix, matrixCsv, matrixToEntries, parseDelimited, parseMatrixCsv } from "../matrix";
import { Pagination } from "./Pagination";

interface Props {
  dataset: DatasetData;
  nClusters: number;
  constraints: ConstraintState;
  onApply: (constraints: ConstraintState) => void;
  draft: string[][] | null;
  onDraftChange: (draft: string[][] | null) => void;
  page: number;
  onPageChange: (page: number) => void;
}

export function MatrixEditor({ dataset, nClusters: k, constraints, onApply, draft: savedDraft, onDraftChange, page: savedPage, onPageChange: setPage }: Props) {
  const n = dataset.points_raw.length;
  const applied = useMemo(() => entriesToMatrix(constraints.u_bar_entries, n, k), [constraints, n, k]);
  const draft = savedDraft ?? applied;
  const dirty = savedDraft !== null;
  const [notice, setNotice] = useState("");
  const [importError, setImportError] = useState("");
  const [reading, setReading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const pageSize = 20;
  const page = Math.min(savedPage, Math.max(0, Math.ceil(n / pageSize) - 1));

  const rowCache = useRef<{ row: string[]; entries: ConstraintState["u_bar_entries"]; error: string }[]>([]);
  const validation = useMemo(() => {
    // Unchanged row arrays reuse their validation; typing validates just the edited row.
    const cache = draft.map((row, i) => {
      if (rowCache.current[i]?.row === row) return rowCache.current[i];
      try { return { row, entries: matrixToEntries([row], 1, k).map((entry) => ({ ...entry, point_index: i })), error: "" }; }
      catch (error) { return { row, entries: [], error: (error as Error).message.replace("Điểm #1", `Điểm #${i + 1}`) }; }
    });
    rowCache.current = cache;
    return { entries: cache.flatMap((row) => row.entries), error: cache.find((row) => row.error)?.error ?? "" };
  }, [draft, n, k]);

  const changeDraft = (next: string[][], message = "") => {
    onDraftChange(next);
    setImportError(""); setNotice(message);
  };

  const editCell = (i: number, c: number, text: string) => {
    changeDraft(draft.map((row, index) => index === i ? row.map((value, column) => column === c ? text : value) : row));
  };

  const importFile = async (file: File) => {
    setImportError(""); setNotice("");
    if (file.size > 5 * 1024 * 1024) { setImportError("File quá lớn. Chọn CSV/TXT tối đa 5 MB."); return; }
    setReading(true);
    try {
      const next = parseMatrixCsv(await file.text(), n, k);
      changeDraft(next, `Đã đọc ${file.name}. Kiểm tra bản xem trước rồi bấm Áp dụng ma trận.`);
      setPage(0);
    } catch (error) { setImportError((error as Error).message); }
    finally { setReading(false); }
  };

  return (
    <section id="supervision-matrix" aria-labelledby="matrix-heading" className="min-w-0 scroll-mt-40 rounded-xl border border-slate-200 bg-white lg:scroll-mt-20">
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 id="matrix-heading" className="text-sm font-semibold text-slate-900">Sàn độ thuộc theo từng điểm</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">{n} điểm × {k} cụm. Mỗi ô là độ thuộc tối thiểu từ 0 đến 1; tổng hàng ≤ 1. Hàng toàn 0 là không ràng buộc.</p>
          </div>
          <span className="text-xs font-medium text-blue-800">{dirty ? "Bản nháp chưa áp dụng" : `${constraints.u_bar_entries.length} ô ràng buộc đang áp dụng`}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="data-button" disabled={!n || reading} onClick={() => fileRef.current?.click()}><Upload size={14} />Import ma trận CSV</button>
          <input ref={fileRef} type="file" accept=".csv,.txt,.tsv" className="sr-only" aria-label="File ma trận bán giám sát" disabled={reading} onChange={(e) => {
            const file = e.target.files?.[0]; e.target.value = "";
            if (file) void importFile(file);
          }} />
          <button type="button" className="data-button" disabled={!n} onClick={() => downloadCsv(`mau-ma-tran-${n}x${k}.csv`, matrixCsv(emptyMatrix(n, k), k))}><Download size={14} />Tải file mẫu</button>
          <button type="button" className="data-button" disabled={!!validation.error || !n} onClick={() => downloadCsv(`ma-tran-${dataset.dataset_id}.csv`, matrixCsv(draft, k))}><Download size={14} />Xuất ma trận CSV</button>
          <button type="button" className="data-button" disabled={!n || reading} onClick={() => changeDraft(emptyMatrix(n, k), "Đã đưa bản nháp về 0. Bấm Áp dụng để xóa ràng buộc đang dùng.")}>Đưa bản nháp về 0</button>
        </div>
        <p className="text-xs leading-relaxed text-slate-600">Nhập trực tiếp hoặc dán vùng ô từ Excel bằng Ctrl+V. File có tiêu đề <code>point_id,cluster_1,…,cluster_{k}</code>; ID theo bảng dữ liệu, từ 1 đến {n}. Điểm không có trong file nhận hàng toàn 0. Dùng dấu chấm thập phân.</p>
        <p className="text-xs text-slate-600">Ū là thông tin hướng dẫn do bạn cung cấp, khác với độ thuộc U trong bảng kết quả. Áp dụng sẽ thay toàn bộ ràng buộc cũ và xóa kết quả mô phỏng trước.</p>
        {(importError || validation.error) && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">{importError || validation.error}</p>}
        {(notice || reading) && <p role="status" className="text-sm text-blue-800">{reading ? "Đang đọc file…" : notice}</p>}
      </div>
      <div className="data-table-region max-h-[480px] overflow-auto" tabIndex={0} role="region" aria-label="Bảng nhập ma trận bán giám sát">
        <table className="data-table">
          <thead><tr><th scope="col" className="sticky left-0 z-20">ID điểm</th>{Array.from({ length: k }, (_, c) => <th scope="col" key={c}>Ū · Cụm {c + 1}</th>)}<th scope="col">Tổng hàng</th></tr></thead>
          <tbody>
            {draft.slice(page * pageSize, (page + 1) * pageSize).map((row, offset) => {
              const i = page * pageSize + offset;
              const sum = row.reduce((total, value) => total + Number(value), 0);
              return <tr key={i}>
                <th scope="row" className="sticky left-0 bg-white">#{i + 1}</th>
                {row.map((cell, c) => <td key={c}><input
                  aria-label={`Điểm ${i + 1}, cụm ${c + 1}`} type="text" inputMode="decimal" value={cell}
                  className="data-input w-24 tabular-nums" onChange={(e) => editCell(i, c, e.target.value)}
                  onPaste={(event) => {
                    const text = event.clipboardData.getData("text");
                    if (!/[\t\r\n]/.test(text)) return;
                    event.preventDefault();
                    try {
                      const cells = parseDelimited(text);
                      if (i + cells.length > n || cells.some((r) => c + r.length > k)) throw new Error("Vùng dán vượt quá kích thước ma trận. Chọn lại ô bắt đầu.");
                      const next = draft.map((r) => [...r]);
                      cells.forEach((r, di) => r.forEach((value, dc) => { next[i + di][c + dc] = value; }));
                      changeDraft(next, "Đã dán vùng ô. Kiểm tra rồi bấm Áp dụng ma trận.");
                    } catch (error) { setImportError((error as Error).message); }
                  }}
                /></td>)}
                <td className={`tabular-nums ${!Number.isFinite(sum) || sum > 1 + 1e-9 ? "font-semibold text-red-800" : "text-slate-600"}`}>{Number.isFinite(sum) ? Number(sum.toFixed(6)) : "Không hợp lệ"}</td>
              </tr>;
            })}
            {!n && <tr><td colSpan={k + 2}>Thêm dữ liệu để nhập ma trận bán giám sát.</td></tr>}
          </tbody>
        </table>
      </div>
      <Pagination page={page} count={n} pageSize={pageSize} onChange={setPage} />
      <div className="dialog-actions flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-slate-600">{new Set(validation.entries.map((e) => e.point_index)).size} điểm có ràng buộc trong bản nháp.</span>
        <div className="flex gap-2">
          <button type="button" className="data-button" disabled={!dirty || reading} onClick={() => {
            onDraftChange(null); setImportError(""); setNotice("Đã bỏ các chỉnh sửa chưa áp dụng.");
          }}>Hủy chỉnh sửa</button>
          <button type="button" className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50" disabled={!!validation.error || !!importError || !dirty || !n || reading} onClick={() => {
            onApply({ u_bar_entries: validation.entries });
          }}>Áp dụng ma trận</button>
        </div>
      </div>
    </section>
  );
}
