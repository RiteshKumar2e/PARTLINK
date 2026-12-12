import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { FileText } from 'lucide-react';
import { useMe } from '../../api/auth';
import { useQuotations } from '../../api/requests';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge, UrgencyMark, VerifiedMark } from '../../components/ui/Badges';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/ui/States';
import { Pagination } from '../../components/ui/Pagination';
import { CONDITION_LABEL, QUOTATION_STATUS } from '../../lib/labels';
import { date, money, relative } from '../../lib/format';

export default function QuotationsPage() {
  const { data: me } = useMe();
  const isBuyer = !!me?.permissions.includes('requests.create');
  const canQuote = !!me?.permissions.includes('quotations.submit');
  const [params, setParams] = useSearchParams();
  const scope = (params.get('scope') as 'received' | 'submitted') ?? (isBuyer ? 'received' : 'submitted');
  const status = params.get('status') ?? undefined;
  const page = Number(params.get('page') ?? 1);
  const { data, isLoading, error, refetch } = useQuotations({ scope, status, page });
  const nav = useNavigate();
  const set = (k: string, v?: string) => {
    const n = new URLSearchParams(params);
    if (v) n.set(k, v);
    else n.delete(k);
    if (k !== 'page') n.delete('page');
    setParams(n, { replace: true });
  };

  return (
    <>
      <PageHeader title="Quotations" subtitle={scope === 'received' ? 'Offers suppliers have made against your requests.' : 'Offers your organization has sent to buyers.'} />
      {isBuyer && canQuote && (
        <div className="tabs" role="tablist" style={{ marginBottom: 'var(--s-4)' }}>
          <button type="button" role="tab" className="tab" aria-selected={scope === 'received'} onClick={() => setParams({ scope: 'received' }, { replace: true })}>Received</button>
          <button type="button" role="tab" className="tab" aria-selected={scope === 'submitted'} onClick={() => setParams({ scope: 'submitted' }, { replace: true })}>Submitted</button>
        </div>
      )}
      <div className="table-toolbar">
        <select className="select" value={status ?? ''} onChange={(e) => set('status', e.target.value || undefined)} aria-label="Status">
          <option value="">All statuses</option>
          {Object.entries(QUOTATION_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>
      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data!.data.length === 0 ? (
        <EmptyState icon={<FileText />} title="No quotations">
          {scope === 'received' ? 'When suppliers quote on your requests, the offers appear here.' : <>Quote on open requests from <Link to="/app/requests?scope=incoming" className="link">the network</Link>.</>}
        </EmptyState>
      ) : (
        <>
          <div className="table-wrap">
            <table className="table table--responsive">
              <thead>
                <tr>
                  <th>Request</th>
                  <th>{scope === 'received' ? 'Supplier' : 'Buyer'}</th>
                  <th>Offer</th>
                  <th className="num">Total</th>
                  <th>Valid until</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data!.data.map((q) => (
                  <tr key={q.id} className="is-clickable" onClick={() => nav(`/app/requests/${q.request.id}`)}>
                    <td className="cell-primary">
                      <Link to={`/app/requests/${q.request.id}`} className="cell-title" onClick={(e) => e.stopPropagation()}>{q.request.title}</Link>
                      <div className="cell-sub"><span className="code">{q.request.reference}</span> · <UrgencyMark urgency={q.request.urgency} /> · needed {date(q.request.requiredBy)}</div>
                    </td>
                    <td data-label={scope === 'received' ? 'Supplier' : 'Buyer'}><div>{q.counterparty.name}</div><VerifiedMark status={q.counterparty.verificationStatus} /></td>
                    <td data-label="Offer">
                      <div>{q.quantity} × {q.partDescription}</div>
                      <div className="cell-sub">{CONDITION_LABEL[q.condition]} · {relative(q.createdAt)}</div>
                    </td>
                    <td data-label="Total" className="num">{money(q.totalMinor, q.currency)}</td>
                    <td data-label="Valid until" className="nowrap">{date(q.validUntil)}</td>
                    <td data-label="Status"><StatusBadge status={QUOTATION_STATUS[q.status]} /></td>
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
