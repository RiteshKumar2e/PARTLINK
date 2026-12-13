import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Check, MapPin, Phone, X } from 'lucide-react';
import { useQuotationAction, useCancelRequest, useRequest, useRequestMatches, useSubmitQuotation, type QuotationInput } from '../../api/requests';
import { ApiError } from '../../api/client';
import type { Condition, Fulfilment, RequestDetail } from '../../api/types';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge, TierBadge, UrgencyMark, VerifiedMark, StockConfidenceBadge } from '../../components/ui/Badges';
import { RequestStepper, SpecTable, Timeline } from '../../components/ui/DataDisplay';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { Field } from '../../components/ui/Field';
import { Alert, EmptyState, ErrorState, LoadingBlock } from '../../components/ui/States';
import { useToast } from '../../components/ui/Toast';
import { CONDITION_LABEL, FULFILMENT_LABEL, PROCUREMENT_STATUS, QUOTATION_STATUS, REQUEST_STATUS, categoryLabel } from '../../lib/labels';
import { date, dateTime, km, money, relative, toLocalInput } from '../../lib/format';

type Q = RequestDetail['quotations'][number];

export default function RequestDetailPage() {
  const { id } = useParams();
  const { data: r, isLoading, error, refetch } = useRequest(id);

  if (isLoading) return <LoadingBlock />;
  if (error || !r) return <ErrorState error={error} onRetry={() => void refetch()} />;

  const closed = ['completed', 'cancelled', 'expired'].includes(r.status);
  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Requests', to: '/app/requests' }, { label: r.reference }]}
        title={r.title}
        meta={
          <>
            <span className="code">{r.reference}</span>
            <StatusBadge status={REQUEST_STATUS[r.status]} />
            <UrgencyMark urgency={r.urgency} />
            <span className="text-muted text-sm">Opened {relative(r.createdAt)}</span>
          </>
        }
        actions={r.viewer.canCancel && <CancelButton id={r.id} />}
      />
      <div className="panel request-progress">
        <RequestStepper status={r.status} history={r.history} />
      </div>
      {r.procurement && (
        <div className="request-callout">
          <div>
            <strong>Procurement {r.procurement.reference}</strong> <StatusBadge status={PROCUREMENT_STATUS[r.procurement.status]} />
            <p className="text-sm text-muted">The accepted quotation is now being fulfilled. Track delivery and completion on the transaction.</p>
          </div>
          <Link to={`/app/transactions/${r.procurement.id}`} className="btn btn--sm">Open transaction <ArrowRight /></Link>
        </div>
      )}
      {r.status === 'expired' && <Alert tone="warning" title="Request expired">The required-by date passed without an accepted quotation.</Alert>}
      {r.viewer.isOwner && !closed && <EscalationNotice r={r} />}

      <div className="split">
        <div className="stack-lg">
          {r.viewer.isOwner ? <QuotationComparison r={r} closed={closed} /> : <SupplierPanel r={r} />}
          {r.viewer.isOwner && !closed && <LiveMatches id={r.id} />}
        </div>
        <aside className="stack-lg">
          <section className="panel">
            <header className="panel__header"><h2 className="panel__title">Requirement</h2></header>
            <div className="panel__body">
              <dl className="dl">
                <dt>Part</dt><dd>{r.partName}</dd>
                {r.manufacturer && <><dt>Manufacturer</dt><dd>{r.manufacturer}</dd></>}
                {r.partNumber && <><dt>Part number</dt><dd className="code">{r.partNumber}</dd></>}
                <dt>Category</dt><dd>{categoryLabel(r.category)}</dd>
                <dt>Quantity</dt><dd>{r.quantity}</dd>
                <dt>Required by</dt><dd>{dateTime(r.requiredBy)}</dd>
                <dt>Condition</dt><dd>{r.acceptableConditions.map((c) => CONDITION_LABEL[c]).join(', ')}</dd>
                <dt>Fulfilment</dt><dd>{FULFILMENT_LABEL[r.fulfilmentPreference]}</dd>
                {r.maxDistanceKm != null && <><dt>Radius</dt><dd>{r.maxDistanceKm} km</dd></>}
                {r.machineInfo && <><dt>Machine</dt><dd>{r.machineInfo}</dd></>}
              </dl>
              {r.notes && <p className="request-notes">{r.notes}</p>}
            </div>
          </section>
          {r.specs.length > 0 && (
            <section className="panel">
              <header className="panel__header"><h2 className="panel__title">Required specifications</h2></header>
              <SpecTable specs={r.specs} />
            </section>
          )}
          {r.buyer && !r.viewer.isOwner && (
            <section className="panel">
              <header className="panel__header"><h2 className="panel__title">Buyer</h2></header>
              <div className="panel__body stack-sm">
                <strong>{r.buyer.name}</strong>
                <VerifiedMark status={r.buyer.verificationStatus} />
                <span className="text-sm text-muted"><MapPin className="icon-inline" aria-hidden /> {[r.buyer.city, r.buyer.country].filter(Boolean).join(', ') || '—'} · {km(r.distanceKm)}</span>
              </div>
            </section>
          )}
          <section className="panel">
            <header className="panel__header"><h2 className="panel__title">Activity</h2></header>
            <div className="panel__body"><Timeline entries={r.history} /></div>
          </section>
        </aside>
      </div>
    </>
  );
}

function CancelButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const cancel = useCancelRequest(id);
  const toast = useToast();
  return (
    <>
      <button type="button" className="btn btn--danger" onClick={() => setOpen(true)}><X /> Cancel request</button>
      <ConfirmDialog
        open={open}
        title="Cancel this request?"
        confirmLabel="Cancel request"
        tone="danger"
        busy={cancel.isPending}
        onClose={() => setOpen(false)}
        onConfirm={() =>
          cancel.mutate(reason, {
            onSuccess: () => { toast.success('Request cancelled. Suppliers with open quotations were notified.'); setOpen(false); },
            onError: (e) => toast.error(e.message),
          })
        }
      >
        <p>Open quotations are closed and any reserved stock is released. This cannot be undone.</p>
        <Field label="Reason (optional)"><textarea className="textarea" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </ConfirmDialog>
    </>
  );
}

function QuotationComparison({ r, closed }: { r: RequestDetail; closed: boolean }) {
  const action = useQuotationAction();
  const toast = useToast();
  const nav = useNavigate();
  const [pending, setPending] = useState<{ q: Q; kind: 'accept' | 'reject' } | null>(null);
  const [note, setNote] = useState('');
  const quotes = useMemo(() => {
    const order: Record<string, number> = { accepted: 0, submitted: 1, rejected: 2, withdrawn: 3, expired: 4 };
    return [...r.quotations].sort((a, b) => (order[a.status]! - order[b.status]!) || a.totalMinor - b.totalMinor);
  }, [r.quotations]);
  const live = quotes.filter((q) => q.status === 'submitted');
  const lowest = live.length ? Math.min(...live.map((q) => q.totalMinor)) : null;
  const nearest = live.length ? Math.min(...live.map((q) => q.supplier.distanceKm ?? Infinity)) : null;

  const confirm = () => {
    if (!pending) return;
    action.mutate(
      { id: pending.q.id, action: pending.kind, note: note || undefined },
      {
        onSuccess: (res) => {
          setPending(null);
          setNote('');
          if (pending.kind === 'accept') {
            toast.success(`Quotation accepted. Procurement ${res?.reference ?? ''} created.`);
            if (res?.procurementId) nav(`/app/transactions/${res.procurementId}`);
          } else toast.info('Quotation rejected.');
        },
        onError: (e) => toast.error(e.message),
      },
    );
  };

  return (
    <section className="panel">
      <header className="panel__header">
        <h2 className="panel__title">Quotations <span className="text-muted">· {r.quotations.length}</span></h2>
        {live.length > 1 && <span className="text-sm text-muted">Sorted by status, then total price</span>}
      </header>
      {quotes.length === 0 ? (
        <EmptyState icon={<Check />} title="No quotations yet">
          {r.matchCount > 0
            ? `${r.matchCount} matching listing${r.matchCount === 1 ? ' was' : 's were'} found and their suppliers notified. Quotations appear here as they respond.`
            : 'No listings currently match. The request stays visible to suppliers on the network.'}
        </EmptyState>
      ) : (
        <div className="quote-list">
          {quotes.map((q) => (
            <article key={q.id} className={`quote-card${q.status === 'accepted' ? ' is-accepted' : ''}${q.status !== 'submitted' && q.status !== 'accepted' ? ' is-closed' : ''}`}>
              <div className="quote-card__head">
                <div>
                  <div className="quote-card__supplier">{q.supplier.name} <VerifiedMark status={q.supplier.verificationStatus} compact /></div>
                  <div className="text-sm text-muted">{q.supplier.city ?? '—'} · {km(q.supplier.distanceKm)} · quoted {relative(q.createdAt)}</div>
                </div>
                <div className="quote-card__price">
                  <div className="quote-card__total">{money(q.totalMinor, q.currency)}</div>
                  <div className="text-sm text-muted">{q.quantity} × {money(q.unitPriceMinor, q.currency)}</div>
                </div>
              </div>
              <div className="quote-card__tags">
                <StatusBadge status={QUOTATION_STATUS[q.status]} />
                {q.status === 'submitted' && q.totalMinor === lowest && live.length > 1 && <span className="badge badge--green">Lowest price</span>}
                {q.status === 'submitted' && q.supplier.distanceKm != null && q.supplier.distanceKm === nearest && live.length > 1 && <span className="badge">Nearest</span>}
                {q.quantity < r.quantity && <span className="badge badge--amber">Partial: {q.quantity} of {r.quantity}</span>}
              </div>
              <dl className="quote-card__grid">
                <div><dt>Part offered</dt><dd>{q.partDescription}{q.partNumber && <> · <span className="code">{q.partNumber}</span></>}</dd></div>
                <div><dt>Condition</dt><dd>{CONDITION_LABEL[q.condition]}</dd></div>
                <div><dt>Fulfilment</dt><dd>{FULFILMENT_LABEL[q.fulfilmentMethod]}</dd></div>
                <div><dt>Lead time</dt><dd>{q.leadTimeNote ?? '—'}</dd></div>
                <div><dt>Availability confirmed</dt><dd>{q.availabilityConfirmedAt ? dateTime(q.availabilityConfirmedAt) : '—'}</dd></div>
                <div><dt>Valid until</dt><dd>{dateTime(q.validUntil)}</dd></div>
              </dl>
              {q.terms && <p className="quote-card__terms">{q.terms}</p>}
              {q.status === 'submitted' && !closed && !r.acceptedQuotationId && (
                <div className="quote-card__actions">
                  <button type="button" className="btn btn--sm" onClick={() => setPending({ q, kind: 'reject' })}>Reject</button>
                  <button type="button" className="btn btn--primary btn--sm" onClick={() => setPending({ q, kind: 'accept' })}><Check /> Accept quotation</button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      <ConfirmDialog
        open={!!pending}
        title={pending?.kind === 'accept' ? 'Accept this quotation?' : 'Reject this quotation?'}
        confirmLabel={pending?.kind === 'accept' ? 'Accept and create procurement' : 'Reject quotation'}
        tone={pending?.kind === 'accept' ? 'primary' : 'danger'}
        busy={action.isPending}
        onClose={() => { setPending(null); setNote(''); }}
        onConfirm={confirm}
      >
        {pending?.kind === 'accept' ? (
          <p>
            You are accepting <strong>{pending.q.supplier.name}</strong>’s offer of {pending.q.quantity} × {pending.q.partDescription} for{' '}
            <strong>{money(pending.q.totalMinor, pending.q.currency)}</strong>. A procurement is created, the stock is reserved and all other quotations are closed.
          </p>
        ) : (
          <p>The supplier is notified. You can still accept another quotation.</p>
        )}
        <Field label="Note to supplier (optional)"><textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </ConfirmDialog>
    </section>
  );
}

/** Tells the buyer what PARTLINK does when an urgent request gets no quotation. */
function EscalationNotice({ r }: { r: RequestDetail }) {
  if (r.urgency !== 'critical' && r.urgency !== 'high') return null;
  if (r.quotations.length > 0 && r.escalationLevel === 0) return null;
  const next = r.nextEscalationAt && new Date(r.nextEscalationAt);
  const nextText = next ? next.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null;
  return (
    <Alert tone={r.escalationLevel > 0 ? 'warning' : 'info'} title={r.escalationLevel > 0 ? 'Search widened' : 'Automatic escalation is on'}>
      {r.escalationLevel > 0 && (
        <>No quotation arrived in time, so PARTLINK widened the search{r.maxDistanceKm ? ` to ${r.maxDistanceKm} km` : ''} and alerted more businesses by email{r.lastEscalatedAt ? ` (${relative(r.lastEscalatedAt)})` : ''}. </>
      )}
      {nextText && r.quotations.length === 0
        ? <>If there is still no quotation by <strong>{nextText}</strong>, PARTLINK {r.escalationLevel > 0 ? 'widens the search again and asks businesses with alternative parts' : 'widens the search radius, reminds matching businesses and alerts new ones'}. </>
        : null}
      Call the businesses below directly to move faster.
    </Alert>
  );
}

function LiveMatches({ id }: { id: string }) {
  const { data, isLoading } = useRequestMatches(id, true);
  if (isLoading) return <LoadingBlock label="Checking current matches…" />;
  if (!data || data.results.length === 0) return null;
  return (
    <section className="panel">
      <header className="panel__header">
        <h2 className="panel__title">Current matches on the network</h2>
        <span className="text-sm text-muted">{data.results.length} listing{data.results.length === 1 ? '' : 's'} · {data.excludedCount} excluded on specification</span>
      </header>
      <div className="table-wrap table-wrap--flush">
        <table className="table table--responsive">
          <thead><tr><th>Listing</th><th>Match</th><th>Supplier</th><th className="num">Free</th><th className="num">Distance</th><th>Stock</th><th><span className="visually-hidden">Contact</span></th></tr></thead>
          <tbody>
            {data.results.slice(0, 8).map((m) => (
              <tr key={m.item.id}>
                <td className="cell-primary">
                  <Link to={`/app/parts/${m.item.id}`} className="cell-title">{m.item.name}</Link>
                  <div className="cell-sub">{m.item.partNumber && <span className="code">{m.item.partNumber}</span>} {CONDITION_LABEL[m.item.condition]}</div>
                </td>
                <td data-label="Match"><TierBadge tier={m.tier} /></td>
                <td data-label="Supplier">{m.supplier.name}</td>
                <td data-label="Free" className="num">{m.item.quantityFree}</td>
                <td data-label="Distance" className="num">{km(m.distanceKm)}</td>
                <td data-label="Stock"><StockConfidenceBadge confidence={m.stockConfidence} /></td>
                <td data-label="Contact">
                  {m.supplier.phone ? (
                    <a className="btn btn--sm" href={`tel:${m.supplier.phone.replace(/[^\d+]/g, '')}`} title={`Call ${m.supplier.name}`}>
                      <Phone /> Call
                    </a>
                  ) : (
                    <span className="text-sm text-muted">No phone</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function SupplierPanel({ r }: { r: RequestDetail }) {
  const mine = r.quotations;
  const action = useQuotationAction();
  const toast = useToast();
  const [withdrawId, setWithdrawId] = useState<string | null>(null);
  const active = mine.find((q) => q.status === 'submitted' || q.status === 'accepted');

  return (
    <>
      {mine.length > 0 && (
        <section className="panel">
          <header className="panel__header"><h2 className="panel__title">Your quotation</h2></header>
          <div className="panel__body stack">
            {mine.map((q) => (
              <div key={q.id} className="my-quote">
                <div>
                  <div className="cluster"><StatusBadge status={QUOTATION_STATUS[q.status]} /><span className="text-sm text-muted">{relative(q.createdAt)}</span></div>
                  <div className="my-quote__line">{q.quantity} × {q.partDescription} · {CONDITION_LABEL[q.condition]} · {FULFILMENT_LABEL[q.fulfilmentMethod]}</div>
                  <div className="text-sm text-muted">Valid until {date(q.validUntil)}</div>
                </div>
                <div className="my-quote__side">
                  <strong className="num">{money(q.totalMinor, q.currency)}</strong>
                  {q.status === 'submitted' && <button type="button" className="btn btn--sm" onClick={() => setWithdrawId(q.id)}>Withdraw</button>}
                </div>
              </div>
            ))}
            {active?.status === 'accepted' && r.procurement && (
              <Link to={`/app/transactions/${r.procurement.id}`} className="btn btn--primary btn--sm">Open transaction {r.procurement.reference} <ArrowRight /></Link>
            )}
          </div>
        </section>
      )}
      {r.viewer.canQuote ? (
        <QuoteForm r={r} />
      ) : (
        !active && <Alert title="Quoting closed">This request is no longer accepting quotations.</Alert>
      )}
      <ConfirmDialog
        open={!!withdrawId}
        title="Withdraw your quotation?"
        confirmLabel="Withdraw"
        tone="danger"
        busy={action.isPending}
        onClose={() => setWithdrawId(null)}
        onConfirm={() =>
          action.mutate(
            { id: withdrawId!, action: 'withdraw' },
            { onSuccess: () => { toast.info('Quotation withdrawn.'); setWithdrawId(null); }, onError: (e) => toast.error(e.message) },
          )
        }
      >
        <p>The buyer will no longer be able to accept it. You can submit a new quotation while the request is open.</p>
      </ConfirmDialog>
    </>
  );
}

function QuoteForm({ r }: { r: RequestDetail }) {
  const submit = useSubmitQuotation(r.id);
  const toast = useToast();
  const first = r.myMatches[0];
  const [itemId, setItemId] = useState<string>(first?.itemId ?? '');
  const fromItem = (iid: string) => r.myMatches.find((m) => m.itemId === iid);
  const initial = fromItem(itemId);
  const [f, setF] = useState({
    partDescription: initial?.name ?? r.partName,
    manufacturer: initial?.manufacturer ?? r.manufacturer ?? '',
    partNumber: initial?.partNumber ?? r.partNumber ?? '',
    condition: (initial?.condition ?? r.acceptableConditions[0] ?? 'new') as Condition,
    quantity: String(Math.min(r.quantity, initial?.quantityFree ?? r.quantity) || r.quantity),
    unitPrice: initial?.priceMinor != null ? String(initial.priceMinor / 100) : '',
    fulfilmentMethod: (r.fulfilmentPreference === 'either' ? 'pickup' : r.fulfilmentPreference) as Fulfilment,
    leadTimeNote: '',
    terms: '',
    validUntil: toLocalInput(new Date(Math.min(new Date(r.requiredBy).getTime(), Date.now() + 3 * 86_400_000))),
  });
  const [confirmed, setConfirmed] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));

  const pickItem = (iid: string) => {
    setItemId(iid);
    const m = fromItem(iid);
    if (!m) return;
    setF((x) => ({
      ...x,
      partDescription: m.name,
      manufacturer: m.manufacturer ?? '',
      partNumber: m.partNumber ?? '',
      condition: m.condition,
      quantity: String(Math.max(1, Math.min(r.quantity, m.quantityFree))),
      unitPrice: m.priceMinor != null ? String(m.priceMinor / 100) : x.unitPrice,
    }));
  };

  const linked = fromItem(itemId);
  const total = Number(f.quantity) * Number(f.unitPrice);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (f.partDescription.trim().length < 2) errs.partDescription = 'Describe the part you are offering.';
    if (!(Number(f.quantity) >= 1)) errs.quantity = 'Quantity must be at least 1.';
    else if (linked && Number(f.quantity) > linked.quantityFree) errs.quantity = `Only ${linked.quantityFree} free in the linked listing.`;
    if (f.unitPrice === '' || !(Number(f.unitPrice) >= 0)) errs.unitPrice = 'Enter a unit price.';
    if (!r.acceptableConditions.includes(f.condition)) errs.condition = 'The buyer does not accept this condition.';
    if (!f.validUntil || new Date(f.validUntil).getTime() <= Date.now()) errs.validUntil = 'Must be in the future.';
    if (!confirmed) errs.confirmAvailability = 'Confirm that the quantity is physically available.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const body: QuotationInput = {
      inventoryItemId: itemId || null,
      partDescription: f.partDescription.trim(),
      manufacturer: f.manufacturer || null,
      partNumber: f.partNumber || null,
      condition: f.condition,
      quantity: Number(f.quantity),
      unitPrice: Number(f.unitPrice),
      currency: linked?.currency ?? 'INR',
      confirmAvailability: true,
      fulfilmentMethod: f.fulfilmentMethod,
      leadTimeNote: f.leadTimeNote || null,
      terms: f.terms || null,
      validUntil: new Date(f.validUntil).toISOString(),
    };
    submit.mutate(body, {
      onSuccess: () => toast.success('Quotation sent to the buyer.'),
      onError: (err) => { if (err instanceof ApiError) setErrors(err.fieldErrors()); },
    });
  };

  return (
    <form className="panel" onSubmit={onSubmit} noValidate>
      <header className="panel__header"><h2 className="panel__title">Submit a quotation</h2></header>
      <div className="panel__body stack">
        {submit.error && !(submit.error instanceof ApiError && submit.error.code === 'VALIDATION_FAILED') && <div className="form-error-banner" role="alert">{submit.error.message}</div>}
        {r.myMatches.length > 0 ? (
          <fieldset className="filter-group">
            <legend>Quote from your stock</legend>
            <div className="match-picker">
              {r.myMatches.map((m) => (
                <label key={m.itemId} className={`match-option${itemId === m.itemId ? ' is-selected' : ''}`}>
                  <input type="radio" name="item" checked={itemId === m.itemId} onChange={() => pickItem(m.itemId)} />
                  <span className="match-option__body">
                    <span className="match-option__name">{m.name}</span>
                    <span className="text-sm text-muted">{m.partNumber && <span className="code">{m.partNumber}</span>} · {CONDITION_LABEL[m.condition]} · {m.quantityFree} free</span>
                  </span>
                  <TierBadge tier={m.tier} />
                </label>
              ))}
              <label className={`match-option${itemId === '' ? ' is-selected' : ''}`}>
                <input type="radio" name="item" checked={itemId === ''} onChange={() => setItemId('')} />
                <span className="match-option__body"><span className="match-option__name">Not from a listing</span><span className="text-sm text-muted">Source or supply outside your listed inventory</span></span>
              </label>
            </div>
          </fieldset>
        ) : (
          <p className="text-sm text-muted">None of your listings matched this request automatically. You can still quote if you can supply the part.</p>
        )}
        <div className="form-grid">
          <Field label="Part offered" required error={errors.partDescription} className="span-all"><input className="input" value={f.partDescription} onChange={(e) => set('partDescription', e.target.value)} /></Field>
          <Field label="Manufacturer"><input className="input" value={f.manufacturer} onChange={(e) => set('manufacturer', e.target.value)} /></Field>
          <Field label="Part number"><input className="input input--mono" value={f.partNumber} onChange={(e) => set('partNumber', e.target.value)} /></Field>
          <Field label="Condition" required error={errors.condition}>
            <select className="select" value={f.condition} onChange={(e) => set('condition', e.target.value)}>
              {(['new', 'refurbished', 'used'] as Condition[]).map((c) => <option key={c} value={c} disabled={!r.acceptableConditions.includes(c)}>{CONDITION_LABEL[c]}{!r.acceptableConditions.includes(c) ? ' (not accepted)' : ''}</option>)}
            </select>
          </Field>
          <Field label="Fulfilment" required>
            <select className="select" value={f.fulfilmentMethod} onChange={(e) => set('fulfilmentMethod', e.target.value)}>
              {Object.entries(FULFILMENT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Quantity" required error={errors.quantity} hint={`Requested: ${r.quantity}`}><input className="input" type="number" min={1} value={f.quantity} onChange={(e) => set('quantity', e.target.value)} /></Field>
          <Field label="Unit price (₹)" required error={errors.unitPrice}><input className="input" type="number" min={0} step="0.01" inputMode="decimal" value={f.unitPrice} onChange={(e) => set('unitPrice', e.target.value)} /></Field>
          <Field label="Lead time" hint="e.g. “Ready for pickup in 2 hours”"><input className="input" value={f.leadTimeNote} onChange={(e) => set('leadTimeNote', e.target.value)} /></Field>
          <Field label="Valid until" required error={errors.validUntil}><input className="input" type="datetime-local" value={f.validUntil} onChange={(e) => set('validUntil', e.target.value)} /></Field>
          <Field label="Terms" className="span-all"><textarea className="textarea" value={f.terms} onChange={(e) => set('terms', e.target.value)} /></Field>
        </div>
        <label className="check confirm-check">
          <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          <span className="check__text">I confirm the quoted quantity is physically available now.{linked && ' This also marks the linked listing as verified today.'}</span>
        </label>
        {errors.confirmAvailability && <span className="field__error">{errors.confirmAvailability}</span>}
        <div className="form-actions">
          <span className="quote-total">Total <strong>{Number.isFinite(total) && total > 0 ? money(Math.round(total * 100)) : '—'}</strong></span>
          <button type="submit" className="btn btn--primary" disabled={submit.isPending}>{submit.isPending && <span className="spinner" aria-hidden />} Send quotation</button>
        </div>
      </div>
    </form>
  );
}
