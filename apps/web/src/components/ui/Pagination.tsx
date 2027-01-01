import { ChevronLeft, ChevronRight } from 'lucide-react';

export function Pagination({
  page,
  totalPages,
  onChange,
  label,
}: {
  page: number;
  totalPages: number;
  onChange: (next: number) => void;
  label?: string;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className="cf-pagination" aria-label={label ?? 'Pagination'}>
      <button
        type="button"
        className="cf-page-btn"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
        aria-label="Previous"
      >
        <ChevronLeft size={16} className="cf-flip-rtl" aria-hidden />
      </button>
      <span className="cf-page-info">
        <bdi>
          {page} / {totalPages}
        </bdi>
      </span>
      <button
        type="button"
        className="cf-page-btn"
        disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}
        aria-label="Next"
      >
        <ChevronRight size={16} className="cf-flip-rtl" aria-hidden />
      </button>
    </div>
  );
}
