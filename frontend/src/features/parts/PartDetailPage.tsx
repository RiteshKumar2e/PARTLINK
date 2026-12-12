import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Flag, MapPin, Phone, Mail } from 'lucide-react';
import { reportListing, useInventoryItem } from '../../api/inventory';
import { useMe } from '../../api/auth';
import { uploadUrl } from '../../api/client';
import { PageHeader } from '../../components/ui/PageHeader';
import { SpecTable } from '../../components/ui/DataDisplay';
import { StatusBadge, StockConfidenceBadge, VerifiedMark } from '../../components/ui/Badges';
import { Alert, ErrorState, LoadingBlock } from '../../components/ui/States';
import { Dialog } from '../../components/ui/Dialog';
import { Field } from '../../components/ui/Field';
import { useToast } from '../../components/ui/Toast';
import { CONDITION_LABEL, ORG_TYPE_LABEL, STOCK_STATUS, categoryLabel } from '../../lib/labels';
import { date, money, num } from '../../lib/format';

export default function PartDetailPage() {
  const { id } = useParams();
  const { data: item, isLoading, error } = useInventoryItem(id);
  const { data: me } = useMe();
  const [reporting, setReporting] = useState(false);

  if (isLoading) return <LoadingBlock />;
  if (error || !item) return <ErrorState error={error} />;
  const s = item.supplier!;

  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Find parts', to: '/app/find' }, { label: item.partNumber ?? item.name }]}
        title={item.name}
        meta={
          <div className="cluster">
            {item.partNumber && <span className="badge badge--mono">{item.partNumber}</span>}
            <span className="text-sm text-muted">{item.manufacturer ?? 'Manufacturer not stated'} · {categoryLabel(item.category)}</span>
          </div>
        }
        actions={
          item.isOwn ? (
            <Link className="btn" to={`/app/inventory/${item.id}`}>Edit listing</Link>
          ) : (
            me?.permissions.includes('listings.report') && (
              <button type="button" className="btn btn--ghost" onClick={() => setReporting(true)}><Flag /> Report listing</button>
            )
          )
        }
      />
      <div className="split">
        <div className="stack-lg">
          {item.stockConfidence.level !== 'confirmed' && (
            <Alert tone="warning" title="Stock not recently confirmed">{item.stockConfidence.label}. Ask the supplier to confirm before relying on this quantity.</Alert>
          )}
          <section className="panel">
            <div className="panel__header"><h2 className="panel__title">Availability</h2><StatusBadge status={STOCK_STATUS[item.status]} /></div>
            <div className="panel__body">
              <dl className="dl">
                <dt>Free quantity</dt><dd className="tabular">{num(item.quantityFree)} {item.unit}</dd>
                <dt>Minimum order</dt><dd>{item.minOrderQuantity} {item.unit}</dd>
                <dt>Unit price</dt><dd>{money(item.priceMinor, item.currency)} <span className="text-xs text-muted">indicative — confirm in a quotation</span></dd>
                <dt>Condition</dt><dd>{CONDITION_LABEL[item.condition]}{item.conditionNotes && <div className="text-sm text-muted">{item.conditionNotes}</div>}</dd>
                <dt>Stock verification</dt><dd><StockConfidenceBadge confidence={item.stockConfidence} /> <span className="text-sm text-muted">{item.lastVerifiedAt ? `on ${date(item.lastVerifiedAt)}` : ''}</span></dd>
              </dl>
            </div>
          </section>
          <section className="panel">
            <div className="panel__header"><h2 className="panel__title">Technical specifications</h2></div>
            <div className="panel__body"><SpecTable specs={item.specs} /></div>
          </section>
          {item.description && (
            <section className="panel"><div className="panel__header"><h2 className="panel__title">Description</h2></div><div className="panel__body"><p>{item.description}</p></div></section>
          )}
          {item.images.length > 0 && (
            <section className="image-grid" aria-label="Part photos">
              {item.images.map((im) => <img key={im.id} src={uploadUrl(im.url)!} alt={`Photo of ${item.name}`} loading="lazy" />)}
            </section>
          )}
        </div>
        <aside className="panel sticky-side">
          <div className="panel__header"><h2 className="panel__title">Supplier</h2><VerifiedMark status={s.verificationStatus} /></div>
          <div className="panel__body stack-sm">
            <Link to={`/app/network/${s.id}`} className="link" style={{ fontWeight: 600 }}>{s.name}</Link>
            <span className="text-sm text-muted">{ORG_TYPE_LABEL[s.type]}</span>
            <span className="cluster text-sm"><MapPin size={14} aria-hidden /> {[s.city, s.country].filter(Boolean).join(', ')}</span>
            {s.phone && <a className="cluster text-sm" href={`tel:${s.phone}`}><Phone size={14} aria-hidden /> {s.phone}</a>}
            {s.contactEmail && <a className="cluster text-sm" href={`mailto:${s.contactEmail}`}><Mail size={14} aria-hidden /> {s.contactEmail}</a>}
          </div>
          {me?.permissions.includes('requests.create') && !item.isOwn && (
            <div className="panel__footer">
              <Link
                className="btn btn--primary btn--block"
                to={`/app/requests/new?${new URLSearchParams({ partName: item.name, ...(item.partNumber ? { partNumber: item.partNumber } : {}), ...(item.manufacturer ? { manufacturer: item.manufacturer } : {}), category: item.category })}`}
              >
                Request a quotation
              </Link>
              <p className="text-xs text-muted" style={{ marginTop: 6 }}>Creates a request routed to this and other matching suppliers.</p>
            </div>
          )}
        </aside>
      </div>
      <ReportDialog open={reporting} onClose={() => setReporting(false)} itemId={item.id} />
    </>
  );
}

function ReportDialog({ open, onClose, itemId }: { open: boolean; onClose: () => void; itemId: string }) {
  const [reason, setReason] = useState('inaccurate_stock');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const submit = async () => {
    setBusy(true);
    try {
      await reportListing(itemId, reason, details);
      toast.success('Report sent to PARTLINK moderators.');
      onClose();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onClose={onClose} title="Report this listing" footer={<><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn btn--primary" type="button" onClick={submit} disabled={busy}>Send report</button></>}>
      <div className="stack">
        <Field label="Reason">
          <select className="select" value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="inaccurate_stock">Stock is not actually available</option>
            <option value="misleading_specs">Specifications are wrong or misleading</option>
            <option value="counterfeit_suspected">Suspected counterfeit part</option>
            <option value="duplicate">Duplicate listing</option>
            <option value="other">Other</option>
          </select>
        </Field>
        <Field label="Details">
          <textarea className="textarea" value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} />
        </Field>
      </div>
    </Dialog>
  );
}
