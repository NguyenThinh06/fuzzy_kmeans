interface Props {
  page: number;
  count: number;
  pageSize: number;
  onChange: (page: number) => void;
}

export function Pagination({ page, count, pageSize, onChange }: Props) {
  const pages = Math.max(1, Math.ceil(count / pageSize));
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
      <span>{count ? `${page * pageSize + 1}–${Math.min(count, (page + 1) * pageSize)} / ${count} điểm` : "0 điểm"}</span>
      <div className="flex items-center gap-3">
        <button type="button" className="data-button" disabled={page === 0} onClick={() => onChange(page - 1)}>Trang trước</button>
        <span>Trang {page + 1} / {pages}</span>
        <button type="button" className="data-button" disabled={page + 1 >= pages} onClick={() => onChange(page + 1)}>Trang sau</button>
      </div>
    </div>
  );
}
