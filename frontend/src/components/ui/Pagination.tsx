import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PageMeta } from '../../api/client';

export function Pagination({ meta, onPage }: { meta: PageMeta | undefined; onPage: (p: number) => void }) {
  if (!meta || meta.total === 0) return null;
  const from = (meta.page - 1) * meta.pageSize + 1;
  const to = Math.min(meta.total, meta.page * meta.pageSize);
  return (
    <div className="table-footer">
      <span className="pagination__info">
        {from}–{to} of {meta.total}
      </span>
      {meta.pageCount > 1 && (
        <div className="pagination">
          <button type="button" className="btn btn--sm btn--icon" onClick={() => onPage(meta.page - 1)} disabled={meta.page <= 1} aria-label="Previous page">
            <ChevronLeft />
          </button>
          <span className="tabular text-sm">
            Page {meta.page} / {meta.pageCount}
          </span>
          <button type="button" className="btn btn--sm btn--icon" onClick={() => onPage(meta.page + 1)} disabled={meta.page >= meta.pageCount} aria-label="Next page">
            <ChevronRight />
          </button>
        </div>
      )}
    </div>
  );
}
