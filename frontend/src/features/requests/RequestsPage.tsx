import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ClipboardList, Plus, Search } from 'lucide-react';
import { useMe } from '../../api/auth';
import { useRequests, type RequestFilters } from '../../api/requests';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge, UrgencyMark, VerifiedMark } from '../../components/ui/Badges';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/ui/States';
import { Pagination } from '../../components/ui/Pagination';
import { QUOTATION_STATUS, REQUEST_STATUS, URGENCY_LABEL } from '../../lib/labels';
import { date, km, relative } from '../../lib/format';

export default function RequestsPage() {
  const { data: me } = useMe();
  const canCreate = !!me?.permissions.includes('requests.create');
  const [params, setParams] = useSearchParams();
  const scope = (params.get('scope') as 'mine' | 'incoming') ?? (canCreate ? 'mine' : 'incoming');
  const [q, setQ] = useState(params.get('q') ?? '');
  const nav = useNavigate();

  const filters: RequestFilters = {
    scope,
    status: params.get('status') ?? undefined,
    urgency: params.get('urgency') ?? undefined,
    matchedOnly: params.get('matched') === 'true' ? 'true' : undefined,
    q: params.get('q') ?? undefined,
    page: Number(params.get('page') ?? 1),
    pageSize: 20,
  };
  const { data, isLoading, error, refetch } = useRequests(filters);
  const set = (k: string, v?: string) => {
    const n = new URLSearchParams(params);
    if (v) n.set(k, v);
    else n.delete(k);
    if (k !== 'page') n.delete('page');
    setParams(n, { replace: true });
  };

  return (
    <>
      <PageHeader
        title={canCreate ? 'Requests' : 'Incoming requests'}
        subtitle={scope === 'mine' ? 'Your emergency and planned spare-part requests and where each one stands.' : 'Open requests from other organizations. Requests matched to your listings are marked.'}
        actions={canCreate && <Link to="/app/requests/new" className="btn btn--primary"><Plus /> New request</Link>}
      />
      {canCreate && (
        <div className="tabs" role="tablist" style={{ marginBottom: 'var(--s-4)' }}>
          <button type="button" role="tab" className="tab" aria-selected={scope === 'mine'} onClick={() => setParams({ scope: 'mine' }, { replace: true })}>My requests</button>
          <button type="button" role="tab" className="tab" aria-selected={scope === 'incoming'} onClick={() => setParams({ scope: 'incoming' }, { replace: true })}>From the network</button>
        </div>
      )}
      <div className="table-toolbar">
        <form className="input-group" role="search" onSubmit={(e) => { e.preventDefault(); set('q', q.trim() || undefined); }}>
          <input className="input" placeholder="Reference, title or part number" value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => set('q', q.trim() || undefined)} aria-label="Search requests" />
          <Search aria-hidden />
        </form>
        {scope === 'mine' && (
          <select className="select" value={filters.status ?? ''} onChange={(e) => set('status', e.target.value || undefined)} aria-label="Status">
            <option value="">All statuses</option>
            {Object.entries(REQUEST_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        )}
        <select className="select" value={filters.urgency ?? ''} onChange={(e) => set('urgency', e.target.value || undefined)} aria-label="Urgency">
          <option value="">Any urgency</option>
          {Object.entries(URGENCY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {scope === 'incoming' && (
          <label className="check text-sm">
            <input type="checkbox" checked={filters.matchedOnly === 'true'} onChange={(e) => set('matched', e.target.checked ? 'true' : undefined)} />
            <span className="check__text">Matched to my listings</span>
          </label>
        )}
      </div>

      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data!.data.length === 0 ? (
        <EmptyState icon={<ClipboardList />} title={scope === 'mine' ? 'No requests yet' : 'No open requests'} actions={scope === 'mine' && canCreate && <Link to="/app/requests/new" className="btn btn--primary btn--sm"><Plus /> New request</Link>}>
          {scope === 'mine' ? 'Create a request when you need a part; it is routed to organizations holding matching stock.' : 'Open requests from nearby organizations will appear here.'}
        </EmptyState>
      ) : (
        <>
          <div className="table-wrap">
            <table className="table table--responsive">
              <thead>
                <tr>
                  <th>Request</th>
                  <th>Urgency</th>
                  <th className="num">Qty</th>
                  <th>Required by</th>
                  {scope === 'incoming' ? <th>Buyer</th> : <th className="num">Matches</th>}
                  {scope === 'incoming' ? <th className="num">Distance</th> : <th className="num">Quotes</th>}
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data!.data.map((r) => (
                  <tr key={r.id} className="is-clickable" onClick={() => nav(`/app/requests/${r.id}`)}>
                    <td className="cell-primary">
                      <Link to={`/app/requests/${r.id}`} className="cell-title" onClick={(e) => e.stopPropagation()}>{r.title}</Link>
                      <div className="cell-sub"><span className="code">{r.reference}</span> · {r.partName}{r.partNumber && <> · <span className="code">{r.partNumber}</span></>} · {relative(r.createdAt)}</div>
                    </td>
                    <td data-label="Urgency"><UrgencyMark urgency={r.urgency} /></td>
                    <td data-label="Quantity" className="num">{r.quantity}</td>
                    <td data-label="Required by" className="nowrap">{date(r.requiredBy)}</td>
                    {scope === 'incoming' ? (
                      <td data-label="Buyer"><div>{r.buyer.name}</div><VerifiedMark status={r.buyer.verificationStatus} /></td>
                    ) : (
                      <td data-label="Matches" className="num">{r.matchCount}</td>
                    )}
                    {scope === 'incoming' ? <td data-label="Distance" className="num">{km(r.distanceKm)}</td> : <td data-label="Quotes" className="num">{r.quotationCount}</td>}
                    <td data-label="Status">
                      {scope === 'incoming' ? (
                        r.myQuotationStatus ? <StatusBadge status={QUOTATION_STATUS[r.myQuotationStatus]} /> : r.myMatchCount > 0 ? <span className="badge badge--green">Matches your stock</span> : <span className="text-sm text-muted">Open</span>
                      ) : (
                        <StatusBadge status={REQUEST_STATUS[r.status]} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination meta={data!.meta} onPage={(p) => set('page', String(p))} />
        </>
      )}
    </>
  );
}
