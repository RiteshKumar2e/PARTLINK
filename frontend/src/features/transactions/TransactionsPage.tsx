import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Package } from 'lucide-react';
import { useProcurements } from '../../api/requests';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge, UrgencyMark } from '../../components/ui/Badges';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/ui/States';
import { Pagination } from '../../components/ui/Pagination';
import { FULFILMENT_LABEL, PROCUREMENT_STATUS } from '../../lib/labels';
import { date, money } from '../../lib/format';

export default function TransactionsPage() {
  const [params, setParams] = useSearchParams();
  const role = (params.get('role') as 'all' | 'buyer' | 'supplier') ?? 'all';
  const status = params.get('status') ?? undefined;
  const page = Number(params.get('page') ?? 1);
  const { data, isLoading, error, refetch } = useProcurements({ role, status, page });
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
      <PageHeader title="Transactions" subtitle="Procurements created from accepted quotations, from confirmation to completion." />
      <div className="table-toolbar">
        <div className="segmented" role="group" aria-label="Role">
          {(['all', 'buyer', 'supplier'] as const).map((r) => (
            <button key={r} type="button" aria-pressed={role === r} onClick={() => set('role', r === 'all' ? undefined : r)}>
              {r === 'all' ? 'All' : r === 'buyer' ? 'Buying' : 'Supplying'}
            </button>
          ))}
        </div>
        <select className="select" value={status ?? ''} onChange={(e) => set('status', e.target.value || undefined)} aria-label="Status">
          <option value="">All statuses</option>
          {Object.entries(PROCUREMENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>
      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data!.data.length === 0 ? (
        <EmptyState icon={<Package />} title="No transactions yet">A transaction is created when a buyer accepts a quotation.</EmptyState>
      ) : (
        <>
          <div className="table-wrap">
            <table className="table table--responsive">
              <thead>
                <tr><th>Procurement</th><th>Role</th><th>Counterparty</th><th className="num">Qty</th><th className="num">Total</th><th>Fulfilment</th><th>Created</th><th>Status</th></tr>
              </thead>
              <tbody>
                {data!.data.map((p) => (
                  <tr key={p.id} className="is-clickable" onClick={() => nav(`/app/transactions/${p.id}`)}>
                    <td className="cell-primary">
                      <Link to={`/app/transactions/${p.id}`} className="cell-title code" onClick={(e) => e.stopPropagation()}>{p.reference}</Link>
                      <div className="cell-sub">{p.partName} · <span className="code">{p.requestReference}</span> · <UrgencyMark urgency={p.urgency} /></div>
                    </td>
                    <td data-label="Role">{p.myRole === 'buyer' ? 'Buying' : p.myRole === 'supplier' ? 'Supplying' : '—'}</td>
                    <td data-label="Counterparty">{p.myRole === 'buyer' ? p.supplierName : p.buyerName}</td>
                    <td data-label="Quantity" className="num">{p.quantity}</td>
                    <td data-label="Total" className="num">{money(p.totalMinor, p.currency)}</td>
                    <td data-label="Fulfilment">{FULFILMENT_LABEL[p.fulfilmentMethod]}</td>
                    <td data-label="Created" className="nowrap">{date(p.createdAt)}</td>
                    <td data-label="Status"><StatusBadge status={PROCUREMENT_STATUS[p.status]} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination meta={data!.meta} onPage={(n) => set('page', String(n))} />
        </>
      )}
    </>
  );
}
