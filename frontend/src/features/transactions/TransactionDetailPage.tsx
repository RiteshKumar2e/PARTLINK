import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Mail, MapPin, Phone } from 'lucide-react';
import { useProcurement, useProcurementStatus } from '../../api/requests';
import type { ProcurementDetail, ProcurementStatus } from '../../api/types';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge, UrgencyMark, VerifiedMark } from '../../components/ui/Badges';
import { Timeline } from '../../components/ui/DataDisplay';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { Field } from '../../components/ui/Field';
import { ErrorState, LoadingBlock } from '../../components/ui/States';
import { useToast } from '../../components/ui/Toast';
import { CONDITION_LABEL, FULFILMENT_LABEL, PROCUREMENT_STATUS } from '../../lib/labels';
import { dateTime, money } from '../../lib/format';

const STEPS: ProcurementStatus[] = ['confirmed', 'in_fulfilment', 'delivered', 'completed'];

const ACTION: Record<ProcurementStatus, { label: string; body: string; tone: 'primary' | 'danger' | 'accent' }> = {
  confirmed: { label: 'Confirm', body: '', tone: 'primary' },
  in_fulfilment: { label: 'Start fulfilment', body: 'Tell the buyer the part is being packed or prepared for pickup.', tone: 'primary' },
  delivered: { label: 'Mark delivered', body: 'Confirm the part has been handed over or delivered. The buyer then confirms completion.', tone: 'primary' },
  completed: { label: 'Confirm received & complete', body: 'Confirm you received the part in the quoted condition. Stock is consumed and the request closes as completed.', tone: 'accent' },
  cancelled: { label: 'Cancel procurement', body: 'Reserved stock is released and the request is cancelled. Use this only if the order cannot go ahead.', tone: 'danger' },
};

export default function TransactionDetailPage() {
  const { id } = useParams();
  const { data: p, isLoading, error, refetch } = useProcurement(id);
  if (isLoading) return <LoadingBlock />;
  if (error || !p) return <ErrorState error={error} onRetry={() => void refetch()} />;
  const stepIndex = STEPS.indexOf(p.status);

  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Transactions', to: '/app/transactions' }, { label: p.reference }]}
        title={`${p.reference} · ${p.partName}`}
        meta={
          <>
            <StatusBadge status={PROCUREMENT_STATUS[p.status]} />
            <UrgencyMark urgency={p.urgency} />
            <span className="text-sm text-muted">You are the {p.myRole === 'observer' ? 'observer' : p.myRole}</span>
          </>
        }
        actions={<Transitions p={p} />}
      />
      {p.status === 'cancelled' ? (
        <div className="panel proc-steps proc-steps--cancelled">This procurement was cancelled. Reserved stock was released.</div>
      ) : (
        <ol className="panel proc-steps" aria-label="Procurement progress">
          {STEPS.map((s, i) => (
            <li key={s} className={i < stepIndex ? 'is-done' : i === stepIndex ? 'is-current' : ''} aria-current={i === stepIndex ? 'step' : undefined}>
              <span className="proc-steps__mark">{i + 1}</span>
              <span>{PROCUREMENT_STATUS[s].label}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="split">
        <div className="stack-lg">
          <section className="panel">
            <header className="panel__header"><h2 className="panel__title">Order</h2><Link to={`/app/requests/${p.request.id}`} className="link text-sm">Request <span className="code">{p.request.reference}</span></Link></header>
            <div className="panel__body">
              <div className="order-summary">
                <div>
                  <div className="order-summary__item">{p.quotation.partDescription}</div>
                  <div className="text-sm text-muted">
                    {p.quotation.manufacturer} {p.quotation.partNumber && <span className="code">{p.quotation.partNumber}</span>} · {CONDITION_LABEL[p.quotation.condition]}
                  </div>
                </div>
                <div className="order-summary__total">
                  <div>{money(p.totalMinor, p.currency)}</div>
                  <div className="text-sm text-muted">{p.quantity} × {money(p.unitPriceMinor, p.currency)}</div>
                </div>
              </div>
              <dl className="dl" style={{ marginTop: 'var(--s-4)' }}>
                <dt>Fulfilment</dt><dd>{FULFILMENT_LABEL[p.fulfilmentMethod]}</dd>
                <dt>Lead time</dt><dd>{p.quotation.leadTimeNote ?? '—'}</dd>
                <dt>Required by</dt><dd>{dateTime(p.request.requiredBy)}</dd>
                {p.request.machineInfo && <><dt>Machine</dt><dd>{p.request.machineInfo}</dd></>}
                <dt>Created</dt><dd>{dateTime(p.createdAt)}</dd>
                {p.completedAt && <><dt>Completed</dt><dd>{dateTime(p.completedAt)}</dd></>}
                {p.quotation.terms && <><dt>Terms</dt><dd style={{ whiteSpace: 'pre-line' }}>{p.quotation.terms}</dd></>}
              </dl>
            </div>
          </section>
          <section className="panel">
            <header className="panel__header"><h2 className="panel__title">History</h2></header>
            <div className="panel__body"><Timeline entries={p.history} /></div>
          </section>
        </div>
        <aside className="stack-lg">
          <ContactCard title="Supplier" c={p.supplier} />
          <ContactCard title="Buyer" c={p.buyer} />
        </aside>
      </div>
    </>
  );
}

function ContactCard({ title, c }: { title: string; c: ProcurementDetail['buyer'] }) {
  return (
    <section className="panel">
      <header className="panel__header"><h2 className="panel__title">{title}</h2></header>
      <div className="panel__body stack-sm">
        <Link to={`/app/network/${c.id}`} className="link"><strong>{c.name}</strong></Link>
        <VerifiedMark status={c.verificationStatus} />
        <ul className="contact-list">
          {(c.addressLine || c.city) && <li><MapPin aria-hidden /> {[c.addressLine, c.city, c.country].filter(Boolean).join(', ')}</li>}
          {c.phone && <li><Phone aria-hidden /> <a href={`tel:${c.phone}`} className="link">{c.phone}</a></li>}
          {c.contactEmail && <li><Mail aria-hidden /> <a href={`mailto:${c.contactEmail}`} className="link">{c.contactEmail}</a></li>}
        </ul>
      </div>
    </section>
  );
}

function Transitions({ p }: { p: ProcurementDetail }) {
  const [target, setTarget] = useState<ProcurementStatus | null>(null);
  const [note, setNote] = useState('');
  const mutate = useProcurementStatus(p.id);
  const toast = useToast();
  if (p.allowedTransitions.length === 0) return null;
  return (
    <>
      <div className="cluster">
        {p.allowedTransitions.map((s) => (
          <button key={s} type="button" className={s === 'cancelled' ? 'btn btn--danger' : s === 'completed' ? 'btn btn--accent' : 'btn btn--primary'} onClick={() => setTarget(s)}>
            {ACTION[s].label}
          </button>
        ))}
      </div>
      <ConfirmDialog
        open={!!target}
        title={target ? `${ACTION[target].label}?` : ''}
        confirmLabel={target ? ACTION[target].label : ''}
        tone={target ? ACTION[target].tone : 'primary'}
        busy={mutate.isPending}
        onClose={() => { setTarget(null); setNote(''); }}
        onConfirm={() =>
          mutate.mutate(
            { status: target!, note: note || undefined },
            {
              onSuccess: () => { toast.success(`Procurement ${PROCUREMENT_STATUS[target!].label.toLowerCase()}.`); setTarget(null); setNote(''); },
              onError: (e) => toast.error(e.message),
            },
          )
        }
      >
        {target && <p>{ACTION[target].body}</p>}
        <Field label="Note (optional)"><textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </ConfirmDialog>
    </>
  );
}
