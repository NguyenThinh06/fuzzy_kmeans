import React, { useState } from "react";
import { Upload, X } from "lucide-react";
import { parseCsvDataset } from "../api";
import type { DatasetData } from "../types";

interface CsvModalProps {
  open: boolean;
  onClose: () => void;
  onLoaded: (dataset: DatasetData) => void;
}

export const CsvModal: React.FC<CsvModalProps> = ({ open, onClose, onLoaded }) => {
  const [name, setName] = useState("Dữ liệu tùy chỉnh");
  const [csvText, setCsvText] = useState("");
  const [labelCol, setLabelCol] = useState<string>("");
  const [redundantCols, setRedundantCols] = useState<string>("");
  const [hasHeader, setHasHeader] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setName(file.name.replace(/\.[^.]+$/, ""));
    const text = await file.text();
    setCsvText(text);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!csvText.trim()) {
      setError("Vui lòng chọn file hoặc dán nội dung CSV/DATA.");
      return;
    }
    try {
      setLoading(true);
      const lbl =
        labelCol.trim() !== "" ? Math.max(0, parseInt(labelCol.trim(), 10) - 1) : null;
      const red = redundantCols
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s !== "")
        .map((s) => parseInt(s, 10) - 1)
        .filter((n) => !Number.isNaN(n) && n >= 0);

      const data = await parseCsvDataset({
        csv_text: csvText,
        label_column: lbl,
        redundant_columns: red,
        has_header: hasHeader,
        name: name.trim() || "Dữ liệu CSV",
      });
      onLoaded(data);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không đọc được file dữ liệu.");
    } finally {
      setLoading(false);
    }
  };

  const previewLines = csvText
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .slice(0, 5);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4">
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Nạp bộ dữ liệu CSV / DATA / TXT
          </h2>
          <button
            onClick={onClose}
            className="rounded p-1 text-slate-500 hover:bg-slate-100"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 p-5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">
                Tên hiển thị
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">
                Chọn tệp từ máy
              </label>
              <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-dashed border-slate-300 bg-slate-50 px-2.5 py-1.5 font-medium text-slate-700 hover:border-blue-500 hover:bg-blue-50/50">
                <Upload className="h-3.5 w-3.5" />
                Chọn file (.csv, .data, .txt)
                <input
                  type="file"
                  accept=".csv,.data,.dat,.txt"
                  className="hidden"
                  onChange={handleFile}
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">
                Cột nhãn (từ 1)
              </label>
              <input
                type="number"
                min={1}
                placeholder="VD: 5 (trống nếu không có)"
                value={labelCol}
                onChange={(e) => setLabelCol(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">
                Cột bỏ qua (ID...)
              </label>
              <input
                type="text"
                placeholder="VD: 1 hoặc 1,2"
                value={redundantCols}
                onChange={(e) => setRedundantCols(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div className="flex items-end pb-1.5">
              <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={hasHeader}
                  onChange={(e) => setHasHeader(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                Dòng đầu là tiêu đề
              </label>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-700">
              Nội dung dữ liệu (phân tách bằng dấu phẩy hoặc khoảng trắng)
            </label>
            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="5.1,3.5,1.4,0.2,Iris-setosa&#10;4.9,3.0,1.4,0.2,Iris-setosa"
              className="w-full rounded-md border border-slate-300 p-2 font-mono-num text-[11px] focus:border-blue-600 focus:outline-none"
            />
          </div>

          {previewLines.length > 0 && (
            <div className="rounded border border-slate-200 bg-slate-50 p-2">
              <div className="mb-1 font-medium text-slate-600">
                Xem trước 5 dòng đầu:
              </div>
              <pre className="overflow-x-auto font-mono-num text-[10.5px] text-slate-700">
                {previewLines.join("\n")}
              </pre>
            </div>
          )}

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-700">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-md bg-blue-700 px-4 py-1.5 font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {loading ? "Đang xử lý..." : "Nạp dữ liệu"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
