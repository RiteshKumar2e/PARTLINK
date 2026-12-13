import { useState } from 'react';
import { Link, NavLink, Route, Routes } from 'react-router-dom';
import { Flag, Search } from 'lucide-react';
import {
  useAdminAction,
  useAdminAudit,
  useAdminOrgs,
  useAdminOverview,
  useAdminProcurements,
  useAdminReports,
  useAdminRequests,
  useAdminUsers,
  type AdminOrg,
  type AdminReport,
} from '../../api/admin';
import type { Verification } from '../../api/types';
import { PageHeader } from '../../components/ui/PageHeader';
import { Badge, StatusBadge, UrgencyMark, VerifiedMark } from '../../components/ui/Badges';
import { BarChart, MetricRow } from '../../components/ui/DataDisplay';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { Field } from '../../components/ui/Field';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/ui/States';
import { Pagination } from '../../components/ui/Pagination';
import { useToast } from '../../components/ui/Toast';
import { AUDIT_LABEL, ORG_TYPE_LABEL, PROCUREMENT_STATUS, REQUEST_STATUS } from '../../lib/labels';
import { date, dateTime, money, num, relative } from '../../lib/format';
import { NotFoundPage } from '../app/NotFoundPage';

const SECTIONS = [
  { to: '/app/admin', label: 'Overview', end: true },
  { to: '/app/admin/organizations', label: 'Organizations' },
  { to: '/app/admin/users', label: 'Users' },
  { to: '/app/admin/reports', label: 'Reports' },
  { to: '/app/admin/requests', label: 'Requests' },
  { to: '/app/admin/transactions', label: 'Transactions' },
  { to: '/app/admin/activity', label: 'Activity' },
];

export default function AdminPage() {
  return (
    <>
      <nav className="tabs admin-tabs" aria-label="Admin sections">
        {SECTIONS.map((s) => (
          <NavLink key={s.to} to={s.to} end={s.end} className="tab">{s.label}</NavLink>
        ))}
      </nav>
      <Routes>
        <Route index element={<Overview />} />
        <Route path="organizations" element={<Organizations />} />
        <Route path="users" element={<Users />} />
        <Route path="reports" element={<Reports />} />
        <Route path="requests" element={<Requests />} />
        <Route path="transactions" element={<Transactions />} />
        <Route path="activity" element={<Activity />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}

const PLAIN = (s: string) => s.replace(/_/g, ' ');

function Overview() {
  const { data, isLoading, error, refetch } = useAdminOverview();
  if (isLoading) return <LoadingBlock />;
  if (error || !data) return <ErrorState error={error} onRetry={() => void refetch()} />;
  return (
    <>
      <PageHeader title="Platform overview" subtitle="Network health across all organizations. Demo organizations are included and flagged elsewhere." />
      <div className="stack-lg">
        <MetricRow metrics={data.metrics} />
        <div className="admin-grid">
          <section className="panel">
            <header className="panel__header"><h2 className="panel__title">Monthly activity</h2></header>
            <div className="panel__body"><BarChart data={data.monthly} /></div>
          </section>
          <section className="panel">
            <header className="panel__header"><h2 className="panel__title">Notification channels</h2></header>
            <ul className="admin-list">
              {data.channels.map((c) => (
                <li key={c.name}>
                  <span className="admin-list__name">{c.name}</span>
                  <span className="text-sm text-muted">{c.status}</span>
                  {c.enabled ? <Badge tone="green" dot>Enabled</Badge> : <Badge dot>Off</Badge>}
                </li>
              ))}
            </ul>
          </section>
          <section className="panel">
            <header className="panel__header"><h2 className="panel__title">Requests by status</h2></header>
            <ul className="admin-list">
              {data.requestsByStatus.length === 0 && <li className="text-sm text-muted">No requests yet.</li>}
              {data.requestsByStatus.map((r) => (
                <li key={r.status}>
                  <span className="admin-list__name">{REQUEST_STATUS[r.status as keyof typeof REQUEST_STATUS]?.label ?? PLAIN(r.status)}</span>
                  <span className="num">{num(r.n)}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="panel">
            <header className="panel__header"><h2 className="panel__title">Procurements by status</h2></header>
            <ul className="admin-list">
              {data.procurementsByStatus.length === 0 && <li className="text-sm text-muted">No procurements yet.</li>}
              {data.procurementsByStatus.map((p) => (
                <li key={`${p.status}-${p.currency}`}>
                  <span className="admin-list__name">{PROCUREMENT_STATUS[p.status as keyof typeof PROCUREMENT_STATUS]?.label ?? PLAIN(p.status)}</span>
                  <span className="num">{num(p.n)}</span>
                  <span className="num text-muted">{money(p.value, p.currency)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}

function SearchBox({ value, onSubmit, placeholder }: { value: string; onSubmit: (v: string) => void; placeholder: string }) {
  const [v, setV] = useState(value);
  return (
    <form className="input-group" role="search" onSubmit={(e) => { e.preventDefault(); onSubmit(v.trim()); }}>
      <input className="input" placeholder={placeholder} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => onSubmit(v.trim())} aria-label={placeholder} />
      <Search aria-hidden />
    </form>
  );
}

function Organizations() {
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const { data, isLoading, error, refetch } = useAdminOrgs({ q: q || undefined, type: type || undefined, status: status || undefined, page });
  const [verifying, setVerifying] = useState<{ org: AdminOrg; status: Verification } | null>(null);
  const [suspending, setSuspending] = useState<AdminOrg | null>(null);
  const [note, setNote] = useState('');
  const action = useAdminAction();
  const toast = useToast();
  const done = (msg: string) => ({ onSuccess: () => { toast.success(msg); setVerifying(null); setSuspending(null); setNote(''); }, onError: (e: Error) => toast.error(e.message) });

  return (
    <>
      <PageHeader title="Organizations" subtitle="Review business registrations, verify organizations and suspend accounts that break the rules." />
      <div className="table-toolbar">
        <SearchBox value={q} onSubmit={(v) => { setQ(v); setPage(1); }} placeholder="Name or city" />
        <select className="select" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} aria-label="Type">
          <option value="">All types</option>
          {Object.entries(ORG_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="select" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Verification">
          <option value="">Any verification</option>
          <option value="pending">Pending review</option>
          <option value="unverified">Unverified</option>
          <option value="verified">Verified</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>
      {isLoading ? <LoadingBlock /> : error ? <ErrorState error={error} onRetry={() => void refetch()} /> : (
        <>
          <div className="table-wrap">
            <table className="table table--responsive">
              <thead><tr><th>Organization</th><th>Type</th><th>Registration</th><th className="num">Members</th><th className="num">Listings</th><th className="num">Requests</th><th>Verification</th><th aria-label="Actions" /></tr></thead>
              <tbody>
                {data!.data.map((o) => (
                  <tr key={o.id} className={o.suspended ? 'is-muted' : ''}>
                    <td className="cell-primary">
                      <div className="cell-title">{o.name} {o.isDemo && <Badge mono>Demo</Badge>} {o.suspended && <Badge tone="red">Suspended</Badge>}</div>
                      <div className="cell-sub">{[o.industrialArea, o.city, o.country].filter(Boolean).join(', ')} · joined {date(o.createdAt)}{o.contactEmail && ` · ${o.contactEmail}`}</div>
                    </td>
                    <td data-label="Type">{ORG_TYPE_LABEL[o.type]}</td>
                    <td data-label="Registration" className="code">{o.registrationNumber ?? '—'}</td>
                    <td data-label="Members" className="num">{o.members}</td>
                    <td data-label="Listings" className="num">{o.listings}</td>
                    <td data-label="Requests" className="num">{o.requests}</td>
                    <td data-label="Verification"><VerifiedMark status={o.verificationStatus} /></td>
                    <td className="text-right">
                      {o.type !== 'platform' && (
                        <div className="cluster admin-actions">
                          {o.verificationStatus !== 'verified' && <button type="button" className="btn btn--sm" onClick={() => setVerifying({ org: o, status: 'verified' })}>Verify</button>}
                          {o.verificationStatus !== 'rejected' && <button type="button" className="btn btn--sm btn--ghost" onClick={() => setVerifying({ org: o, status: 'rejected' })}>{o.verificationStatus === 'verified' ? 'Revoke' : 'Reject'}</button>}
                          <button type="button" className="btn btn--sm btn--ghost" onClick={() => setSuspending(o)}>{o.suspended ? 'Reinstate' : 'Suspend'}</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination meta={data!.meta} onPage={setPage} />
        </>
      )}
      <ConfirmDialog
        open={!!verifying}
        title={verifying?.status === 'verified' ? `Verify ${verifying.org.name}?` : `Mark ${verifying?.org.name ?? ''} as not verified?`}
        confirmLabel={verifying?.status === 'verified' ? 'Verify organization' : 'Confirm'}
        tone={verifying?.status === 'verified' ? 'primary' : 'danger'}
        busy={action.isPending}
        onClose={() => { setVerifying(null); setNote(''); }}
        onConfirm={() => action.mutate({ path: `/organizations/${verifying!.org.id}/verification`, body: { status: verifying!.status, note: note || null } }, done('Verification updated.'))}
      >
        <p>{verifying?.status === 'verified' ? 'Confirm you have checked the registration details. The organization is marked verified across the network.' : 'The organization is notified and loses its verified mark.'}</p>
        <Field label={verifying?.status === 'verified' ? 'Internal note (optional)' : 'Reason shown to the organization'}><textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </ConfirmDialog>
      <ConfirmDialog
        open={!!suspending}
        title={suspending?.suspended ? `Reinstate ${suspending.name}?` : `Suspend ${suspending?.name ?? ''}?`}
        confirmLabel={suspending?.suspended ? 'Reinstate' : 'Suspend organization'}
        tone={suspending?.suspended ? 'primary' : 'danger'}
        busy={action.isPending}
        onClose={() => { setSuspending(null); setNote(''); }}
        onConfirm={() => action.mutate({ path: `/organizations/${suspending!.id}/suspension`, body: { suspended: !suspending!.suspended, note: note || null } }, done(suspending!.suspended ? 'Organization reinstated.' : 'Organization suspended.'))}
      >
        <p>{suspending?.suspended ? 'Members can sign in again and listings return to search.' : 'Members lose access to every part of the app immediately, and the organization’s listings are hidden from search and the network map.'}</p>
        <Field label="Note (recorded in the audit log)"><textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </ConfirmDialog>
    </>
  );
}

function Users() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const { data, isLoading, error, refetch } = useAdminUsers({ q: q || undefined, page });
  const action = useAdminAction();
  const toast = useToast();
  return (
    <>
      <PageHeader title="Users" subtitle="All user accounts across organizations." />
      <div className="table-toolbar"><SearchBox value={q} onSubmit={(v) => { setQ(v); setPage(1); }} placeholder="Name or email" /></div>
      {isLoading ? <LoadingBlock /> : error ? <ErrorState error={error} onRetry={() => void refetch()} /> : (
        <>
          <div className="table-wrap">
            <table className="table table--responsive">
              <thead><tr><th>User</th><th>Organization</th><th>Role</th><th>Email</th><th>Last sign-in</th><th aria-label="Actions" /></tr></thead>
              <tbody>
                {data!.data.map((u) => (
                  <tr key={u.id} className={u.disabledAt ? 'is-muted' : ''}>
                    <td className="cell-primary"><div className="cell-title">{u.fullName}</div><div className="cell-sub">{u.email}</div></td>
                    <td data-label="Organization"><div>{u.orgName}</div><div className="cell-sub">{ORG_TYPE_LABEL[u.orgType]}</div></td>
                    <td data-label="Role">{u.memberRole}</td>
                    <td data-label="Email">{u.emailVerifiedAt ? <span className="text-sm">Verified</span> : <Badge tone="amber">Unverified</Badge>}</td>
                    <td data-label="Last sign-in" className="text-sm text-muted">{u.lastLoginAt ? relative(u.lastLoginAt) : 'Never'}</td>
                    <td className="text-right">
                      {u.orgType !== 'platform' && (
                        <button
                          type="button"
                          className="btn btn--sm btn--ghost"
                          disabled={action.isPending}
                          onClick={() => action.mutate({ path: `/users/${u.id}/access`, body: { disabled: !u.disabledAt } }, { onSuccess: () => toast.success(u.disabledAt ? 'Access restored.' : 'User disabled and signed out.'), onError: (e) => toast.error(e.message) })}
                        >
                          {u.disabledAt ? 'Enable' : 'Disable'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination meta={data!.meta} onPage={setPage} />
        </>
      )}
    </>
  );
}

function Reports() {
  const [status, setStatus] = useState('open');
  const { data, isLoading, error, refetch } = useAdminReports(status);
  const [resolving, setResolving] = useState<{ r: AdminReport; status: 'resolved' | 'dismissed' } | null>(null);
  const [hide, setHide] = useState(true);
  const [note, setNote] = useState('');
  const action = useAdminAction();
  const toast = useToast();
  return (
    <>
      <PageHeader title="Listing reports" subtitle="Reports raised by organizations about inaccurate, duplicate or misleading listings." />
      <div className="table-toolbar">
        <div className="segmented" role="group" aria-label="Status">
          {['open', 'resolved', 'dismissed'].map((s) => <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}>{s[0]!.toUpperCase() + s.slice(1)}</button>)}
        </div>
      </div>
      {isLoading ? <LoadingBlock /> : error ? <ErrorState error={error} onRetry={() => void refetch()} /> : data!.data.length === 0 ? (
        <EmptyState icon={<Flag />} title={`No ${status} reports`} />
      ) : (
        <div className="table-wrap">
          <table className="table table--responsive">
            <thead><tr><th>Listing</th><th>Reason</th><th>Reported by</th><th>Raised</th>{status === 'open' && <th aria-label="Actions" />}</tr></thead>
            <tbody>
              {data!.data.map((r) => (
                <tr key={r.id}>
                  <td className="cell-primary">
                    <Link to={`/app/parts/${r.inventoryItemId}`} className="cell-title">{r.itemName}</Link>
                    <div className="cell-sub">{r.itemPartNumber && <span className="code">{r.itemPartNumber}</span>} · {r.ownerOrgName}{r.itemVisibility === 'private' && ' · hidden'}</div>
                  </td>
                  <td data-label="Reason"><div className="text-capitalize">{PLAIN(r.reason)}</div>{r.details && <div className="cell-sub">{r.details}</div>}</td>
                  <td data-label="Reported by">{r.reporterOrgName}</td>
                  <td data-label="Raised" className="text-sm text-muted">{relative(r.createdAt)}</td>
                  {status === 'open' && (
                    <td className="text-right">
                      <div className="cluster admin-actions">
                        <button type="button" className="btn btn--sm" onClick={() => { setHide(true); setResolving({ r, status: 'resolved' }); }}>Resolve</button>
                        <button type="button" className="btn btn--sm btn--ghost" onClick={() => setResolving({ r, status: 'dismissed' })}>Dismiss</button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ConfirmDialog
        open={!!resolving}
        title={resolving?.status === 'resolved' ? 'Resolve report' : 'Dismiss report'}
        confirmLabel={resolving?.status === 'resolved' ? 'Resolve' : 'Dismiss'}
        busy={action.isPending}
        onClose={() => { setResolving(null); setNote(''); }}
        onConfirm={() =>
          action.mutate(
            { path: `/reports/${resolving!.r.id}/resolve`, body: { status: resolving!.status, hideListing: resolving!.status === 'resolved' && hide, note: note || null } },
            { onSuccess: () => { toast.success('Report updated.'); setResolving(null); setNote(''); }, onError: (e) => toast.error(e.message) },
          )
        }
      >
        {resolving?.status === 'resolved' && (
          <label className="check">
            <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} />
            <span className="check__text">Hide “{resolving.r.itemName}” from the network until the owner corrects it</span>
          </label>
        )}
        <Field label="Note (recorded in the audit log)"><textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </ConfirmDialog>
    </>
  );
}

function Requests() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const { data, isLoading, error, refetch } = useAdminRequests({ status: status || undefined, page });
  return (
    <>
      <PageHeader title="Requests" subtitle="Every spare-part request on the platform." />
      <div className="table-toolbar">
        <select className="select" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Status">
          <option value="">All statuses</option>
          {Object.entries(REQUEST_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>
      {isLoading ? <LoadingBlock /> : error ? <ErrorState error={error} onRetry={() => void refetch()} /> : (
        <>
          <div className="table-wrap">
            <table className="table table--responsive">
              <thead><tr><th>Request</th><th>Buyer</th><th>Urgency</th><th className="num">Qty</th><th className="num">Matches</th><th>Required by</th><th>Status</th></tr></thead>
              <tbody>
                {data!.data.map((r) => (
                  <tr key={r.id}>
                    <td className="cell-primary"><div className="cell-title">{r.title}</div><div className="cell-sub"><span className="code">{r.reference}</span> · {relative(r.createdAt)}</div></td>
                    <td data-label="Buyer">{r.buyerName}</td>
                    <td data-label="Urgency"><UrgencyMark urgency={r.urgency} /></td>
                    <td data-label="Quantity" className="num">{r.quantity}</td>
                    <td data-label="Matches" className="num">{r.matchCount}</td>
                    <td data-label="Required by" className="nowrap">{date(r.requiredBy)}</td>
                    <td data-label="Status"><StatusBadge status={REQUEST_STATUS[r.status]} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination meta={data!.meta} onPage={setPage} />
        </>
      )}
    </>
  );
}

function Transactions() {
  const [page, setPage] = useState(1);
  const { data, isLoading, error, refetch } = useAdminProcurements(page);
  return (
    <>
      <PageHeader title="Transactions" subtitle="All procurements created from accepted quotations." />
      {isLoading ? <LoadingBlock /> : error ? <ErrorState error={error} onRetry={() => void refetch()} /> : (
        <>
          <div className="table-wrap">
            <table className="table table--responsive">
              <thead><tr><th>Procurement</th><th>Buyer</th><th>Supplier</th><th className="num">Total</th><th>Created</th><th>Status</th></tr></thead>
              <tbody>
                {data!.data.map((p) => (
                  <tr key={p.id}>
                    <td className="cell-primary"><div className="cell-title code">{p.reference}</div><div className="cell-sub">{p.partName} · <span className="code">{p.requestReference}</span></div></td>
                    <td data-label="Buyer">{p.buyerName}</td>
                    <td data-label="Supplier">{p.supplierName}</td>
                    <td data-label="Total" className="num">{money(p.totalMinor, p.currency)}</td>
                    <td data-label="Created" className="nowrap">{date(p.createdAt)}</td>
                    <td data-label="Status"><StatusBadge status={PROCUREMENT_STATUS[p.status]} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination meta={data!.meta} onPage={setPage} />
        </>
      )}
    </>
  );
}

function Activity() {
  const { data, isLoading, error, refetch } = useAdminAudit();
  return (
    <>
      <PageHeader title="Activity log" subtitle="The most recent audited actions across the platform. Entries are append-only." />
      {isLoading ? <LoadingBlock /> : error ? <ErrorState error={error} onRetry={() => void refetch()} /> : (
        <div className="table-wrap">
          <table className="table table--responsive">
            <thead><tr><th>When</th><th>Action</th><th>Organization</th><th>Detail</th></tr></thead>
            <tbody>
              {data!.map((a) => (
                <tr key={a.id}>
                  <td data-label="When" className="nowrap text-sm" title={dateTime(a.createdAt)}>{relative(a.createdAt)}</td>
                  <td data-label="Action">{AUDIT_LABEL[a.action] ?? a.action}<div className="cell-sub code">{a.entityType}</div></td>
                  <td data-label="Organization">{a.actorOrgName ?? 'System'}</td>
                  <td data-label="Detail" className="text-sm">{a.summary ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
