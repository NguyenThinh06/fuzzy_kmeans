import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

interface Props {
  open: boolean;
  title: string;
  onClose: () => void;
  compact?: boolean;
  children: ReactNode;
}

export function WorkspaceDialog({ open, title, onClose, compact = false, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) {
      trigger.current = document.activeElement as HTMLElement;
      dialog?.showModal();
    } else if (!open && dialog?.open) {
      dialog.close();
      trigger.current?.focus();
    }
  }, [open]);
  return <dialog ref={ref} aria-label={title} className={`workspace-dialog${compact ? " workspace-dialog--compact" : ""}`} onCancel={(e) => { e.preventDefault(); onClose(); }}>
    <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
      <h2 tabIndex={-1} className="min-w-0 text-lg font-bold text-slate-900">{title}</h2>
      <button type="button" className="data-button shrink-0" aria-label={`Đóng ${title}`} onClick={onClose}><X size={18} />Đóng</button>
    </div>
    <div className="workspace-dialog-content">{children}</div>
  </dialog>;
}
