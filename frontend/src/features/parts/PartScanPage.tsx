import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MapPin, Package, Pencil, QrCode, Search } from 'lucide-react';
import { useScannedPart } from '../../api/parts';
import { ApiError, uploadUrl } from '../../api/client';
import { Badge, StatusBadge, StockConfidenceBadge, VerifiedMark } from '../../components/ui/Badges';
import { LoadingBlock } from '../../components/ui/States';
import { MarketingFooter, MarketingHeader } from '../marketing/MarketingChrome';
import { categoryLabel, CONDITION_LABEL, ORG_TYPE_LABEL, STOCK_STATUS } from '../../lib/labels';
import { date, money, num } from '../../lib/format';
import { usePageMeta } from '../../lib/meta';

/** Opened by scanning a part's QR label: /p/PL-3FA92C1B. Works signed in or not. */
export default function PartScanPage() {
  const { code = '' } = useParams();
  const { data: part, isLoading, error } = useScannedPart(code);
  const [active, setActive] = useState(0);
  usePageMeta(part ? `${part.name} · ${part.code} · PARTLINK` : `${code} · PARTLINK`, part ? `${part.name}${part.partNumber ? ` (${part.partNumber})` : ''} listed on PARTLINK.` : 'Part details on PARTLINK.');

  let body: React.ReactNode;
  if (isLoading) body = <LoadingBlock label="Loading part…" />;
  else if (error || !part) {
    const gone = error instanceof ApiError && error.status === 404;
    body = (
      <div className="scan-empty">
        <QrCode aria-hidden />
        <h1>{gone ? 'Part not found' : 'Could not load this part'}</h1>
        <p className="text-muted">
          {gone ? (error.message.includes('no longer') ? error.message : `No public PARTLINK part has the code ${code}. Check the label, or the listing may be private.`) : 'Check your connection and scan again.'}
        </p>
        <Link className="btn" to="/">Go to PARTLINK</Link>
      </div>
    );
  } else {
    const photo = part.images[active] ?? part.images[0];
    const place = [part.supplier.city, part.supplier.region, part.supplier.country].filter(Boolean).join(', ');
    body = (
      <article className="scan">
        <div className="scan__media">
          {photo ? (
            <img className="scan__photo" src={uploadUrl(photo.url) ?? undefined} alt={`Photo of ${part.name}`} />
          ) : (
            <div className="scan__photo scan__photo--empty"><Package aria-hidden /><span>No photo yet</span></div>
          )}
          {part.images.length > 1 && (
            <div className="scan__thumbs" role="group" aria-label="Photos">
              {part.images.map((im, i) => (
                <button key={im.id} type="button" aria-pressed={i === active} aria-label={`Photo ${i + 1}`} onClick={() => setActive(i)}>
                  <img src={uploadUrl(im.url) ?? undefined} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="scan__info">
          <div className="cluster">
            <Badge mono>{part.code}</Badge>
            <Badge>{CONDITION_LABEL[part.condition]}</Badge>
            {part.archived ? <Badge tone="amber">Removed from listings</Badge> : <StatusBadge status={STOCK_STATUS[part.status]} />}
          </div>
          <h1 className="scan__title">{part.name}</h1>
          {(part.manufacturer || part.partNumber) && (
            <p className="scan__pn">
              {part.manufacturer && <span>{part.manufacturer}</span>}
              {part.partNumber && <span className="code">{part.partNumber}</span>}
            </p>
          )}

          <dl className="scan__facts">
            <div><dt>Category</dt><dd>{categoryLabel(part.category)}</dd></div>
            {part.modelNumber && <div><dt>Model</dt><dd className="code">{part.modelNumber}</dd></div>}
            <div><dt>Stock</dt><dd>{part.quantityFree !== undefined ? `${num(part.quantityFree)} ${part.unit} available` : part.inStock ? 'In stock' : 'Not available right now'}</dd></div>
            {part.priceMinor != null && <div><dt>Indicative price</dt><dd>{money(part.priceMinor, part.currency)} / {part.unit}</dd></div>}
            {part.minOrderQuantity !== undefined && part.minOrderQuantity > 1 && <div><dt>Minimum order</dt><dd>{num(part.minOrderQuantity)} {part.unit}</dd></div>}
            <div><dt>Stock checked</dt><dd><StockConfidenceBadge confidence={part.stockConfidence} />{part.lastVerifiedAt && <span className="text-sm text-muted"> {date(part.lastVerifiedAt)}</span>}</dd></div>
            {part.viewer === 'owner' && (
              <>
                {part.storageLocation && <div><dt>Storage location</dt><dd>{part.storageLocation}</dd></div>}
                {part.sku && <div><dt>Internal SKU</dt><dd className="code">{part.sku}</dd></div>}
                {(part.quantityReserved ?? 0) > 0 && <div><dt>Reserved</dt><dd>{num(part.quantityReserved)} {part.unit} for accepted orders</dd></div>}
              </>
            )}
          </dl>

          <div className="scan__actions">
            {part.viewer === 'owner' && part.itemId && (
              <Link className="btn btn--primary" to={`/app/inventory/${part.itemId}`}><Pencil /> Edit this part</Link>
            )}
            {part.viewer === 'member' && part.itemId && (
              <Link className="btn btn--primary" to={`/app/parts/${part.itemId}`}><Package /> View and request a quote</Link>
            )}
            {part.viewer === 'public' && (
              <>
                <Link className="btn btn--primary" to={`/login?next=${encodeURIComponent(`/p/${part.code}`)}`}>Sign in to see price and stock</Link>
                <Link className="btn" to="/register">Join PARTLINK</Link>
              </>
            )}
            {part.viewer !== 'public' && part.partNumber && (
              <Link className="btn" to={`/app/find?q=${encodeURIComponent(part.partNumber)}`}><Search /> Find other suppliers</Link>
            )}
          </div>
        </div>

        {part.description && (
          <section className="scan__section"><h2>Description</h2><p>{part.description}</p></section>
        )}
        {part.condition !== 'new' && part.conditionNotes && (
          <section className="scan__section"><h2>Condition</h2><p>{part.conditionNotes}</p></section>
        )}
        {part.specs.length > 0 && (
          <section className="scan__section">
            <h2>Specifications</h2>
            <dl className="scan__specs">
              {part.specs.map((s, i) => (
                <div key={i}><dt>{s.label}</dt><dd>{s.value}{s.unit ? ` ${s.unit}` : ''}</dd></div>
              ))}
            </dl>
          </section>
        )}
        <section className="scan__section scan__supplier">
          <h2>Listed by</h2>
          <p className="scan__supplier-name">{part.supplier.name} <VerifiedMark status={part.supplier.verificationStatus} compact /></p>
          <p className="text-sm text-muted">
            {ORG_TYPE_LABEL[part.supplier.type]}
            {place && <><span aria-hidden> · </span><MapPin className="inline-icon" aria-hidden /> {place}</>}
          </p>
        </section>
      </article>
    );
  }

  return (
    <div className="landing">
      <MarketingHeader />
      <main className="mk-container scan-page">{body}</main>
      <MarketingFooter />
    </div>
  );
}
