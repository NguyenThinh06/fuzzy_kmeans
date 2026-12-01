import { useEffect, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { parseCsvDataset, previewCsv, type CsvPreview } from "../api";
import type { DatasetData } from "../types";
import { WorkspaceDialog } from "./WorkspaceDialog";
import { Pagination } from "./Pagination";
import { FilePicker } from "./FilePicker";

interface Props { open: boolean; onClose: () => void; onLoaded: (dataset: DatasetData) => void | Promise<void>; }

export function CsvModal({ open, onClose, onLoaded }: Props) {
  const [name, setName] = useState("Dữ liệu tùy chỉnh");
  const [text, setText] = useState("");
  const [label, setLabel] = useState("");
  const [excluded, setExcluded] = useState<number[]>([]);
  const [header, setHeader] = useState(false);
  const [delimiter, setDelimiter] = useState("auto");
  const [page, setPage] = useState(0);
  const [preview, setPreview] = useState<CsvPreview | null>(null);
  const [previewKey, setPreviewKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const [fileError, setFileError] = useState("");
  const [fileRevision, setFileRevision] = useState(0);
  const pageSize = 25;
  const configKey = JSON.stringify([text, label, excluded, header, delimiter, page, fileRevision]);
  const latest = useRef({ configKey, open });
  latest.current = { configKey, open };
  const fileVersion = useRef(0);

  useEffect(() => {
    if (!open || !text.trim() || fileError) return;
    const controller = new AbortController();
    setLoading(true); setError("");
    const timer = window.setTimeout(() => {
      previewCsv({ csv_text: text, label_column: label === "" ? null : Number(label), redundant_columns: excluded, has_header: header, name, delimiter, page, page_size: pageSize }, controller.signal)
        .then((value) => { if (!controller.signal.aborted) { setPreview(value); setPreviewKey(configKey); } })
        .catch((err) => { if (!controller.signal.aborted) { setError((err as Error).message); setPreviewKey(""); } })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [open, configKey, fileError]);

  const canApply = !!preview?.valid && previewKey === configKey && !loading && !fileError && !error && !applying;

  return <WorkspaceDialog open={open} title="Nhập dữ liệu CSV" onClose={() => { if (!applying) onClose(); }}>
    <form onSubmit={async (event) => {
      event.preventDefault();
      if (!canApply) return;
      setApplying(true); setError("");
      const key = configKey;
      try {
        const data = await parseCsvDataset({ csv_text: text, label_column: label === "" ? null : Number(label), redundant_columns: excluded, has_header: header, delimiter, name: name.trim() || "Dữ liệu CSV" });
        if (latest.current.open && latest.current.configKey === key) await onLoaded(data);
      } catch (err) { if (latest.current.open) setError((err as Error).message); }
      finally { setApplying(false); }
    }}>
      <div className="space-y-4 p-4 text-sm">
        <p className="text-slate-600">Chọn file để xem bảng bên dưới. Dữ liệu đang mô phỏng chỉ thay đổi khi bấm Sử dụng dữ liệu. Tối đa 5 MB, 10.000 điểm và 100 thuộc tính.</p>
        <FilePicker label="Chọn file CSV" inputLabel="File dữ liệu CSV" accept=".csv,.data,.dat,.txt,.tsv" hint="Hỗ trợ CSV, DATA, TXT và TSV · Tối đa 5 MB" disabled={applying} onSelect={async (file) => {
              const version = ++fileVersion.current;
              if (file.size > 5 * 1024 * 1024) { setFileError("File quá lớn. Chọn file tối đa 5 MB."); return; }
              setFileError("");
              try {
                const content = await file.text();
                if (version !== fileVersion.current) return;
                setText(content); setName(file.name.replace(/\.[^.]+$/, "")); setLabel(""); setExcluded([]); setPage(0); setPreview(null); setPreviewKey(""); setError(""); setFileRevision((v) => v + 1);
              } catch { setFileError("Không đọc được file. Hãy chọn lại."); }
        }} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="space-y-1">Tên dữ liệu<input className="data-input block w-full" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} /></label>
          <label className="space-y-1">Dấu phân cách<select className="data-input block w-full" value={delimiter} onChange={(e) => { setDelimiter(e.target.value); setPage(0); setLabel(""); setExcluded([]); }}>
            <option value="auto">Tự nhận diện</option><option value="comma">Dấu phẩy (,)</option><option value="semicolon">Dấu chấm phẩy (;)</option><option value="tab">Tab</option><option value="space">Khoảng trắng</option>
          </select></label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={header} onChange={(e) => { setHeader(e.target.checked); setPage(0); }} />Dòng đầu là tiêu đề</label>
        </div>
        <details><summary className="cursor-pointer text-blue-800">Dán hoặc sửa nội dung file</summary>
          <textarea aria-label="Nội dung CSV" className="data-input mt-2 w-full font-mono-num text-xs" rows={4} value={text} onChange={(e) => { setText(e.target.value); setFileError(""); setPage(0); }} />
        </details>
        {preview && <div className="flex flex-wrap items-center gap-4 rounded-md bg-slate-50 p-3">
          <label>Cột nhãn <select className="data-input ml-2" aria-label="Cột nhãn" value={label} onChange={(e) => { const next = e.target.value; setLabel(next); setExcluded((current) => current.filter((c) => String(c) !== next)); }}>
            <option value="">Không có nhãn</option>{preview.headers.map((value, c) => <option key={c} value={c}>{c + 1}. {value}</option>)}
          </select></label>
          <span className="text-xs text-slate-600">Chọn Bỏ qua ở đầu cột để loại ID hoặc cột không dùng. Các ô lỗi được đánh dấu kèm thông báo.</span>
        </div>}
        {(error || fileError) && <p role="alert" className="rounded-md bg-red-50 p-3 text-red-800">{fileError || error}</p>}
        {loading && <p role="status" className="text-blue-800">Đang kiểm tra bảng dữ liệu…</p>}
        {preview && <p role="status">{preview.n_rows} dòng · {preview.headers.length} cột · {preview.n_features} thuộc tính sử dụng{preview.valid ? " · Dữ liệu hợp lệ" : " · Cần sửa lỗi trước khi sử dụng"}</p>}
        {!!preview?.issues.length && <div role="alert" className="max-h-28 overflow-auto rounded-md bg-red-50 p-3 text-xs text-red-800">{preview.issues.slice(0, 10).map((issue, i) => <p key={i}>Dòng dữ liệu {issue.row}, cột {issue.column}: {issue.message}</p>)}{preview.issues.length > 10 && <p>Đang hiển thị 10 lỗi đầu; bảng đánh dấu tối đa 100 lỗi.</p>}</div>}
      </div>
      {preview && <>
        <div role="region" aria-label="Bảng xem trước CSV" tabIndex={0} className="data-table-region max-h-[48dvh] overflow-auto">
          <table className="data-table"><thead><tr><th scope="col">ID điểm</th>{preview.headers.map((value, c) => <th scope="col" key={c}>
            <div>{value}</div><label className="mt-1 flex items-center gap-1 text-xs font-normal"><input type="checkbox" checked={excluded.includes(c)} disabled={String(c) === label} aria-label={`Bỏ qua cột ${c + 1}`} onChange={(e) => setExcluded((current) => e.target.checked ? [...current, c] : current.filter((item) => item !== c))} />{String(c) === label ? "Nhãn thật" : "Bỏ qua"}</label>
          </th>)}</tr></thead><tbody>{preview.rows.map((row, i) => <tr key={i}><th scope="row">#{page * pageSize + i + 1}</th>{row.map((value, c) => {
            const issue = preview.issues.find((item) => item.row === page * pageSize + i + 1 && item.column === c + 1);
            return <td key={c} title={issue?.message} className={issue ? "bg-red-50 text-red-800" : excluded.includes(c) ? "text-slate-500 line-through" : String(c) === label ? "bg-blue-50" : ""}>{value || "(trống)"}{issue && <AlertTriangle className="ml-2 inline-block" size={14} aria-label="Ô không hợp lệ" />}</td>;
          })}</tr>)}</tbody></table>
        </div>
        <Pagination page={page} count={preview.n_rows} pageSize={pageSize} onChange={setPage} />
      </>}
      {!text.trim() && <p className="p-8 text-center text-slate-600">Bảng xem trước xuất hiện ngay sau khi bạn chọn file hoặc dán nội dung.</p>}
      <div className="dialog-actions flex justify-end gap-2">
        <button type="button" className="data-button" disabled={applying} onClick={onClose}>Đóng, giữ bản nháp</button>
        <button type="submit" disabled={!canApply} className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">{applying ? "Đang chuẩn bị dữ liệu…" : "Sử dụng dữ liệu"}</button>
      </div>
    </form>
  </WorkspaceDialog>;
}
