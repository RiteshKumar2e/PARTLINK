import { uploadUrl } from '../../api/client';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Boxes, Plus, Search, Upload, RefreshCw } from 'lucide-react';
import { useInventory, useVerifyStock, type InventoryFilters } from '../../api/inventory';
import { useMe } from '../../api/auth';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge, StockConfidenceBadge } from '../../components/ui/Badges';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/ui/States';
import { Pagination } from '../../components/ui/Pagination';
import { useToast } from '../../components/ui/Toast';
import { CATEGORIES, CONDITION_LABEL, STOCK_STATUS, categoryLabel } from '../../lib/labels';
import { money, num } from '../../lib/format';
import type { Condition } from '../../api/types';

type SortKey = NonNullable<InventoryFilters['sort']>;

export default function InventoryPage() {
  const [params, setParams] = useSearchParams();
  const { data: me } = useMe();
  const nav = useNavigate();
  const toast = useToast();
  const verify = useVerifyStock();
  const isRepair = me?.organization.type === 'repair_shop';
  const [q, setQ] = useState(params.get('q') ?? '');

  const filters: InventoryFilters = {
    q: params.get('q') ?? undefined,
    category: params.get('category') ?? undefined,
    condition: params.get('condition') ?? undefined,
    status: params.get('status') ?? undefined,
    stale: params.get('stale') === 'true' ? 'true' : undefined,
    sort: (params.get('sort') as SortKey) ?? 'updated',
    dir: (params.get('dir') as 'asc' | 'desc') ?? 'desc',
    page: Number(params.get('page') ?? 1),
    pageSize: 25,
  };
  const { data, isLoading, error, refetch, isFetching } = useInventory(filters);

  const setFilter = (k: string, v: string | undefined) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k !== 'page') next.delete('page');
    setParams(next, { replace: true });
  };
  const sortBy = (k: SortKey) => {
    const next = new URLSearchParams(params);
    const same = filters.sort === k;
    next.set('sort', k);
    next.set('dir', same && filters.dir === 'desc' ? 'asc' : 'desc');
    setParams(next, { replace: true });
  };
  const SortHead = ({ k, label, num: isNum }: { k: SortKey; label: string; num?: boolean }) => (
    <th className={isNum ? 'num' : undefined} aria-sort={filters.sort === k ? (filters.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="sort-btn" onClick={() => sortBy(k)} aria-sort={filters.sort === k ? (filters.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
        {label} {filters.sort === k && (filters.dir === 'asc' ? <ArrowUp /> : <ArrowDown />)}
      </button>
    </th>
  );
  const filtered = Boolean(filters.q || filters.category || filters.condition || filters.status || filters.stale);

  return (
    <>
      <PageHeader
        title={me?.organization.type === 'factory' ? 'My inventory' : 'Catalogue'}
        subtitle="Listings marked “network” are discoverable by other organizations. Keep stock counts verified — unconfirmed counts are shown to buyers as unverified."
        actions={
          <>
            <Link to="/app/inventory/import" className="btn"><Upload /> Import CSV / Excel</Link>
            <Link to="/app/inventory/new" className="btn btn--primary"><Plus /> Add part</Link>
          </>
        }
      />
      {isRepair && (
        <div className="tabs" role="tablist" style={{ marginBottom: 'var(--s-4)' }}>
          {([undefined, 'new', 'refurbished', 'used'] as (Condition | undefined)[]).map((c) => (
            <button key={c ?? 'all'} type="button" role="tab" className="tab" aria-selected={filters.condition === c} onClick={() => setFilter('condition', c)}>
              {c ? CONDITION_LABEL[c] : 'All parts'}
            </button>
          ))}
        </div>
      )}
      <div className="table-toolbar">
        <form className="input-group" role="search" onSubmit={(e) => { e.preventDefault(); setFilter('q', q.trim() || undefined); }}>
          <input className="input" placeholder="Search name, part number, SKU" value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => setFilter('q', q.trim() || undefined)} aria-label="Search inventory" />
          <Search aria-hidden />
        </form>
        <select className="select" value={filters.category ?? ''} onChange={(e) => setFilter('category', e.target.value || undefined)} aria-label="Category">
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
        {!isRepair && (
          <select className="select" value={filters.condition ?? ''} onChange={(e) => setFilter('condition', e.target.value || undefined)} aria-label="Condition">
            <option value="">Any condition</option>
            {Object.entries(CONDITION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        )}
        <select className="select" value={filters.status ?? ''} onChange={(e) => setFilter('status', e.target.value || undefined)} aria-label="Availability">
          <option value="">Any availability</option>
          {Object.entries(STOCK_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <label className="check text-sm">
          <input type="checkbox" checked={filters.stale === 'true'} onChange={(e) => setFilter('stale', e.target.checked ? 'true' : undefined)} />
          <span className="check__text">Needs stock check</span>
        </label>
        {isFetching && !isLoading && <span className="spinner" aria-label="Updating" />}
      </div>

      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data!.data.length === 0 ? (
        filtered ? (
          <EmptyState icon={<Search />} title="No listings match these filters" actions={<button className="btn btn--sm" onClick={() => setParams({}, { replace: true })}>Clear filters</button>} />
        ) : (
          <EmptyState icon={<Boxes />} title="Your inventory is empty" actions={<><Link to="/app/inventory/new" className="btn btn--primary btn--sm"><Plus /> Add part</Link><Link to="/app/inventory/import" className="btn btn--sm"><Upload /> Import a spreadsheet</Link></>}>
            List spare parts with part numbers and specifications so the matching engine can route relevant requests to you.
          </EmptyState>
        )
      ) : (
        <>
          <div className="table-wrap">
            <table className="table table--responsive">
              <thead>
                <tr>
                  <SortHead k="name" label="Part" />
                  <th>Category</th>
                  <th>Condition</th>
                  <SortHead k="quantity" label="On hand" num />
                  <th className="num">Reserved</th>
                  <th className="num">Unit price</th>
                  <th>Status</th>
                  <SortHead k="verified" label="Stock check" />
                  <th><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {data!.data.map((i) => (
                  <tr key={i.id} className="is-clickable" onClick={() => nav(`/app/inventory/${i.id}`)}>
                    <td className="cell-primary">
                      <div className="cluster" style={{ flexWrap: 'nowrap' }}>
                        {i.images[0] ? <img className="thumb" src={uploadUrl(i.images[0].url) ?? undefined} alt="" loading="lazy" /> : <span className="thumb thumb--empty" aria-hidden />}
                        <div style={{ minWidth: 0 }}>
                          <Link to={`/app/inventory/${i.id}`} className="cell-title" onClick={(e) => e.stopPropagation()}>{i.name}</Link>
                          <div className="cell-sub">
                            {i.manufacturer ?? '—'}{i.partNumber && <> · <span className="code">{i.partNumber}</span></>}
                            {i.visibility === 'private' && <> · <span className="badge">Private</span></>}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td data-label="Category">{categoryLabel(i.category)}</td>
                    <td data-label="Condition">{CONDITION_LABEL[i.condition]}</td>
                    <td data-label="On hand" className="num">{num(i.quantityAvailable)} <span className="text-xs text-subtle">{i.unit}</span></td>
                    <td data-label="Reserved" className="num">{num(i.quantityReserved ?? 0)}</td>
                    <td data-label="Unit price" className="num">{money(i.priceMinor, i.currency)}</td>
                    <td data-label="Status"><StatusBadge status={STOCK_STATUS[i.status]} /></td>
                    <td data-label="Stock check"><StockConfidenceBadge confidence={i.stockConfidence} /></td>
                    <td className="text-right">
                      <button
                        type="button"
                        className="btn btn--sm"
                        title="Confirm the on-hand count is correct today"
                        disabled={verify.isPending}
                        onClick={(e) => {
                          e.stopPropagation();
                          verify.mutate(i.id, { onSuccess: () => toast.success(`Stock confirmed for ${i.name}`), onError: (err) => toast.error(err) });
                        }}
                      >
                        <RefreshCw /> Confirm stock
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination meta={data!.meta} onPage={(p) => setFilter('page', String(p))} />
        </>
      )}
    </>
  );
}
