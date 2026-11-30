import { useId, useRef, useState } from "react";
import { Upload } from "lucide-react";

interface Props {
  label: string;
  inputLabel: string;
  accept: string;
  hint: string;
  disabled?: boolean;
  onSelect: (file: File) => void | Promise<void>;
}

export function FilePicker({ label, inputLabel, accept, hint, disabled, onSelect }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [filename, setFilename] = useState("");

  return <div className="min-w-0 space-y-2">
    <div className="flex min-w-0 flex-wrap items-center gap-3">
      <button type="button" className="data-button import-button" disabled={disabled} aria-describedby={hintId} onClick={() => input.current?.click()}>
        <Upload size={16} aria-hidden="true" />{label}
      </button>
      <span className="min-w-0 break-all text-sm text-slate-700" aria-live="polite">{filename || "Chưa chọn file"}</span>
    </div>
    <p id={hintId} className="text-xs text-slate-600">{hint}</p>
    <input ref={input} type="file" className="hidden" accept={accept} aria-label={inputLabel} disabled={disabled} onChange={(event) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;
      setFilename(file.name);
      void onSelect(file);
    }} />
  </div>;
}
