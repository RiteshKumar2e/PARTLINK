import { Link, Navigate } from 'react-router-dom';
import { ArrowRight, Check, ClipboardList, Clock, Lock, Plus, Receipt, Search, Upload, X } from 'lucide-react';
import { resendVerification, useMe } from '../../api/auth';
import { useToast } from '../../components/ui/Toast';
import { isLocked } from '../../lib/access';
import { VerificationRequest } from '../../components/account/VerificationRequest';
import type { Me } from '../../api/types';
import { useInventorySummary } from '../../api/inventory';
import { useAnalytics } from '../../api/network';
import { useProcurements, useQuotations, useRequests } from '../../api/requests';
import { PageHeader } from '../../components/ui/PageHeader';
import { MetricRow } from '../../components/ui/DataDisplay';
import { StatusBadge, UrgencyMark } from '../../components/ui/Badges';
import { Alert, EmptyState, ErrorState, LoadingBlock } from '../../components/ui/States';
import { PROCUREMENT_STATUS, QUOTATION_STATUS, REQUEST_STATUS, STOCK_STATUS } from '../../lib/labels';
import { date, km, money, num, relative } from '../../lib/format';
import type { StockStatus } from '../../api/types';

export default function OverviewPage() {
  const { data: me } = useMe();
  if (!me) return null;
  if (me.organization.type === 'platform') return <Navigate to="/app/admin" replace />;
  const isFactory = me.organization.type === 'factory';
  const first = me.user.fullName.split(' ')[0] ?? me.user.fullName;
  if (isLocked(me)) return <VerificationSteps me={me} first={first} />;

  return (
    <>
      <PageHeader
        title={`Good to see you, ${first}`}
        subtitle={isFactory ? 'Active requests, incoming quotations and the state of your spare-parts stock.' : 'Requests matching your stock, your open quotations and listings that need a stock check.'}
        actions={
          isFactory ? (
            <>
              <Link to="/app/find" className="btn"><Search /> Find parts</Link>
              <Link to="/app/requests/new" className="btn btn--primary"><Plus /> New request</Link>
            </>
          ) : (
            <>
              <Link to="/app/inventory/import" className="btn"><Upload /> Import stock</Link>
              <Link to="/app/requests" className="btn btn--primary"><ClipboardList /> Incoming requests</Link>
            </>
          )
        }
      />
      <MetricsSection isFactory={isFactory} />
      <div className="dash-grid">
        {isFactory ? <MyActiveRequests /> : <IncomingRequests />}
        <InventoryHealth />
      </div>
      <div className="dash-grid">
        <RecentQuotations scope={isFactory ? 'received' : 'submitted'} />
        <RecentTransactions />
      </div>
    </>
  );
}

/** Shown instead of the dashboard until the email and the business are verified. */
function VerificationSteps({ me, first }: { me: Me; first: string }) {
  const toast = useToast();
  const status = me.organization.verificationStatus;
  const emailDone = me.user.emailVerified;
  const resend = async () => {
    try {
      await resendVerification();
      toast.success('Verification email sent. Check your inbox.');
    } catch (e) {
      toast.error(e);
    }
  };
  const steps: { title: string; text: React.ReactNode; state: 'done' | 'current' | 'waiting' | 'failed' }[] = [
    { title: 'Account created', text: `${me.organization.name} is registered on PARTLINK.`, state: 'done' },
    {
      title: 'Verify your email',
      text: emailDone ? (
        `${me.user.email} is verified.`
      ) : (
        <>
          Open the link we sent to {me.user.email}. Not there? Check spam, or{' '}
          <button type="button" className="link-btn" onClick={resend}>send it again</button>.
        </>
      ),
      state: emailDone ? 'done' : 'current',
    },
    {
      title: 'Business verification',
      text:
        status === 'rejected' ? (
          <>
            PARTLINK could not verify your business{me.organization.verificationNote ? `: ${me.organization.verificationNote}` : '.'} Correct your
            details in <Link to="/app/settings">Settings</Link>, then ask for a new review.{' '}
            <VerificationRequest />
          </>
        ) : emailDone ? (
          <>
            PARTLINK checks your business details so everyone on the network knows who they are dealing with. We will email you when it is
            done. <VerificationRequest />
          </>
        ) : (
          'PARTLINK checks your business details once your email is verified.'
        ),
      state: status === 'rejected' ? 'failed' : emailDone ? 'current' : 'waiting',
    },
    {
      title: me.organization.type === 'factory' ? 'Find parts and send requests' : 'List your stock and answer requests',
      text: 'Opens as soon as both checks are complete.',
      state: 'waiting',
    },
  ];
  return (
    <>
      <PageHeader title={`Welcome, ${first}`} subtitle="A couple of checks before your workspace opens." />
      <section className="panel verify-steps" aria-label="Account verification">
        <ol>
          {steps.map((s) => (
            <li key={s.title} className={`verify-step verify-step--${s.state}`}>
              <span className="verify-step__icon" aria-hidden>
                {s.state === 'done' ? <Check /> : s.state === 'failed' ? <X /> : s.state === 'current' ? <Clock /> : <Lock />}
              </span>
              <div>
                <div className="verify-step__title">
                  {s.title}
                  <span className="visually-hidden"> ({s.state === 'done' ? 'complete' : s.state === 'failed' ? 'needs attention' : s.state === 'current' ? 'in progress' : 'not started'})</span>
                </div>
                <p className="verify-step__text">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="verify-steps__foot">
          Meanwhile you can complete your business profile in <Link to="/app/settings">Settings</Link>.
        </p>
      </section>
    </>
  );
}

function MetricsSection({ isFactory }: { isFactory: boolean }) {
  const { data, isLoading, error } = useAnalytics();
  if (isLoading) return <div className="skeleton" style={{ height: 92 }} />;
  if (error || !data) return null;
  const metrics = isFactory
    ? [...data.buyer.filter((m) => ['active_requests', 'first_quote_hours', 'completed_procurements', 'downtime_avoided'].includes(m.key)), ...data.supplier.filter((m) => m.key === 'units_free')]
    : data.supplier.filter((m) => ['matched_requests_30d', 'units_free', 'avg_response_hours', 'quote_acceptance', 'stale_listings'].includes(m.key));
  return (
    <section className="section" aria-label="Key metrics">
      <MetricRow metrics={metrics} />
      <p className="text-xs text-subtle" style={{ marginTop: 6 }}>Measured from PARTLINK records. Values marked “Estimate” rely on a stated assumption — see Analytics.</p>
    </section>
  );
}

function MyActiveRequests() {
  const { data, isLoading, error, refetch } = useRequests({ scope: 'mine', active: 'true', pageSize: 6 });
  return (
    <section className="panel">
      <div className="panel__header">
        <h2 className="panel__title">Active requests</h2>
        <Link to="/app/requests" className="btn btn--ghost btn--sm">All requests <ArrowRight /></Link>
      </div>
      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <div className="panel__body"><ErrorState error={error} onRetry={() => void refetch()} /></div>
      ) : data!.data.length === 0 ? (
        <div className="panel__body">
          <EmptyState icon={<ClipboardList />} title="No active requests" actions={<Link to="/app/requests/new" className="btn btn--primary btn--sm"><Plus /> New request</Link>}>
            When a line is waiting on a part, raise a request and PARTLINK routes it to matching stock nearby.
          </EmptyState>
        </div>
      ) : (
        <div className="list-rows">
          {data!.data.map((r) => (
            <Link key={r.id} to={`/app/requests/${r.id}`} className="list-row">
              <div className="grow">
                <div className="cluster">
                  <span className="code">{r.reference}</span>
                  <UrgencyMark urgency={r.urgency} />
                </div>
                <div className="truncate" style={{ fontWeight: 500, marginTop: 2 }}>{r.title}</div>
                <div className="text-xs text-muted">{r.quantity} × {r.partName} · needed by {date(r.requiredBy)}</div>
              </div>
              <div className="text-right">
                <StatusBadge status={REQUEST_STATUS[r.status]} />
                <div className="text-xs text-muted" style={{ marginTop: 4 }}>{r.quotationCount} quote{r.quotationCount === 1 ? '' : 's'} · {r.matchCount} matches</div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

function IncomingRequests() {
  const { data, isLoading, error, refetch } = useRequests({ scope: 'incoming', matchedOnly: 'true', pageSize: 6 });
  return (
    <section className="panel">
      <div className="panel__header">
        <h2 className="panel__title">Requests matching your stock</h2>
        <Link to="/app/requests" className="btn btn--ghost btn--sm">All incoming <ArrowRight /></Link>
      </div>
      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <div className="panel__body"><ErrorState error={error} onRetry={() => void refetch()} /></div>
      ) : data!.data.length === 0 ? (
        <div className="panel__body">
          <EmptyState icon={<ClipboardList />} title="No matching requests right now">
            Requests are routed to you when the matching engine finds your listings. Complete specifications and fresh stock counts improve matching.
          </EmptyState>
        </div>
      ) : (
        <div className="list-rows">
          {data!.data.map((r) => (
            <Link key={r.id} to={`/app/requests/${r.id}`} className="list-row">
              <div className="grow">
                <div className="cluster"><UrgencyMark urgency={r.urgency} /><span className="text-xs text-muted">{r.buyer.name}</span></div>
                <div className="truncate" style={{ fontWeight: 500, marginTop: 2 }}>{r.quantity} × {r.partName} {r.partNumber && <span className="code">{r.partNumber}</span>}</div>
                <div className="text-xs text-muted">Needed by {date(r.requiredBy)} · {km(r.distanceKm)}</div>
              </div>
              {r.myQuotationStatus ? <StatusBadge status={QUOTATION_STATUS[r.myQuotationStatus]} /> : <span className="btn btn--sm">Quote</span>}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

function InventoryHealth() {
  const { data, isLoading } = useInventorySummary();
  const order: StockStatus[] = ['available', 'pending_verification', 'reserved', 'unavailable'];
  return (
    <section className="panel">
      <div className="panel__header">
        <h2 className="panel__title">Inventory</h2>
        <Link to="/app/inventory" className="btn btn--ghost btn--sm">Manage <ArrowRight /></Link>
      </div>
      <div className="panel__body stack">
        {isLoading || !data ? (
          <div className="skeleton" style={{ height: 120 }} />
        ) : (
          <>
            <table className="table table--compact" style={{ border: 0 }}>
              <thead><tr><th>Status</th><th className="num">Listings</th><th className="num">Units</th></tr></thead>
              <tbody>
                {order.map((s) => {
                  const row = data.byStatus.find((b) => b.status === s);
                  return (
                    <tr key={s}>
                      <td><StatusBadge status={STOCK_STATUS[s]} /></td>
                      <td className="num">{num(row?.items ?? 0)}</td>
                      <td className="num">{num(row?.units ?? 0)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {data.staleCount > 0 && (
              <Alert tone="warning" title={`${data.staleCount} listing${data.staleCount === 1 ? '' : 's'} need a stock check`}>
                Unconfirmed counts are shown to buyers as unverified. <Link to="/app/inventory?stale=true" className="link">Review now</Link>
              </Alert>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function RecentQuotations({ scope }: { scope: 'received' | 'submitted' }) {
  const { data, isLoading } = useQuotations({ scope });
  return (
    <section className="panel">
      <div className="panel__header">
        <h2 className="panel__title">{scope === 'received' ? 'Quotations received' : 'Your quotations'}</h2>
        <Link to="/app/quotations" className="btn btn--ghost btn--sm">View all <ArrowRight /></Link>
      </div>
      {isLoading ? (
        <LoadingBlock />
      ) : !data || data.data.length === 0 ? (
        <div className="panel__body"><p className="text-sm text-muted">No quotations yet.</p></div>
      ) : (
        <div className="list-rows">
          {data.data.slice(0, 5).map((q) => (
            <Link key={q.id} to={`/app/requests/${q.request.id}`} className="list-row">
              <div className="grow">
                <div className="truncate" style={{ fontWeight: 500 }}>{q.counterparty.name}</div>
                <div className="text-xs text-muted">{q.request.reference} · {q.quantity} × {q.partDescription} · {relative(q.createdAt)}</div>
              </div>
              <div className="text-right">
                <div className="tabular" style={{ fontWeight: 500 }}>{money(q.totalMinor, q.currency)}</div>
                <StatusBadge status={QUOTATION_STATUS[q.status]} />
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

function RecentTransactions() {
  const { data, isLoading } = useProcurements({ role: 'all' });
  return (
    <section className="panel">
      <div className="panel__header">
        <h2 className="panel__title">Recent procurement activity</h2>
        <Link to="/app/transactions" className="btn btn--ghost btn--sm">Transactions <ArrowRight /></Link>
      </div>
      {isLoading ? (
        <LoadingBlock />
      ) : !data || data.data.length === 0 ? (
        <div className="panel__body">
          <EmptyState icon={<Receipt />} title="No transactions yet">Accepted quotations become procurement records here.</EmptyState>
        </div>
      ) : (
        <div className="list-rows">
          {data.data.slice(0, 5).map((p) => (
            <Link key={p.id} to={`/app/transactions/${p.id}`} className="list-row">
              <div className="grow">
                <div className="cluster"><span className="code">{p.reference}</span><span className="text-xs text-muted">{p.myRole === 'buyer' ? `from ${p.supplierName}` : `to ${p.buyerName}`}</span></div>
                <div className="text-xs text-muted">{p.quantity} × {p.partName} · updated {relative(p.updatedAt)}</div>
              </div>
              <StatusBadge status={PROCUREMENT_STATUS[p.status]} />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
