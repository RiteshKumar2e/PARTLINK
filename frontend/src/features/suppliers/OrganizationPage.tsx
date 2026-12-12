import { Link, useParams } from 'react-router-dom';
import { Globe, Mail, MapPin, Phone } from 'lucide-react';
import { usePublicOrg } from '../../api/network';
import { uploadUrl } from '../../api/client';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge, StockConfidenceBadge, VerifiedMark } from '../../components/ui/Badges';
import { NetworkMap } from '../../components/map/NetworkMap';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/ui/States';
import { CONDITION_LABEL, ORG_TYPE_LABEL, STOCK_STATUS, categoryLabel } from '../../lib/labels';
import { km, money } from '../../lib/format';
import { Package } from 'lucide-react';

export default function OrganizationPage() {
  const { id } = useParams();
  const { data: o, isLoading, error, refetch } = usePublicOrg(id);
  if (isLoading) return <LoadingBlock />;
  if (error || !o) return <ErrorState error={error} onRetry={() => void refetch()} />;
  const hasLoc = o.latitude != null && o.longitude != null;

  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Supplier network', to: '/app/suppliers' }, { label: o.name }]}
        title={o.name}
        meta={
          <>
            <span className="badge">{ORG_TYPE_LABEL[o.type]}</span>
            <VerifiedMark status={o.verificationStatus} />
            {o.distanceKm != null && <span className="text-sm text-muted">{km(o.distanceKm)} from your site</span>}
          </>
        }
      />
      <div className="split">
        <section className="panel">
          <header className="panel__header"><h2 className="panel__title">Network listings <span className="text-muted">· {o.listings.length}</span></h2></header>
          {o.listings.length === 0 ? (
            <EmptyState icon={<Package />} title="No public listings">This organization has no network-visible stock at the moment.</EmptyState>
          ) : (
            <div className="table-wrap table-wrap--flush">
              <table className="table table--responsive">
                <thead><tr><th>Part</th><th>Condition</th><th className="num">Free</th><th className="num">Price</th><th>Stock</th></tr></thead>
                <tbody>
                  {o.listings.map((i) => (
                    <tr key={i.id}>
                      <td className="cell-primary">
                        <div className="cell-with-thumb">
                          {i.images[0] ? <img className="thumb" src={uploadUrl(i.images[0].url) ?? undefined} alt="" loading="lazy" /> : <span className="thumb thumb--empty" aria-hidden />}
                          <div>
                            <Link to={`/app/parts/${i.id}`} className="cell-title">{i.name}</Link>
                            <div className="cell-sub">{i.manufacturer} {i.partNumber && <span className="code">{i.partNumber}</span>} · {categoryLabel(i.category)}</div>
                          </div>
                        </div>
                      </td>
                      <td data-label="Condition">{CONDITION_LABEL[i.condition]}</td>
                      <td data-label="Free" className="num">{i.quantityFree} {i.unit}</td>
                      <td data-label="Price" className="num">{i.priceMinor != null ? money(i.priceMinor, i.currency) : 'On request'}</td>
                      <td data-label="Stock">{i.status === 'available' ? <StockConfidenceBadge confidence={i.stockConfidence} /> : <StatusBadge status={STOCK_STATUS[i.status]} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <aside className="stack-lg">
          <section className="panel">
            <header className="panel__header"><h2 className="panel__title">Profile</h2></header>
            <div className="panel__body stack">
              {o.description && <p className="text-sm">{o.description}</p>}
              <ul className="contact-list">
                {(o.addressLine || o.city) && <li><MapPin aria-hidden /> {[o.addressLine, o.city, o.region, o.country].filter(Boolean).join(', ')}</li>}
                {o.phone && <li><Phone aria-hidden /> <a className="link" href={`tel:${o.phone}`}>{o.phone}</a></li>}
                {o.contactEmail && <li><Mail aria-hidden /> <a className="link" href={`mailto:${o.contactEmail}`}>{o.contactEmail}</a></li>}
                {o.website && <li><Globe aria-hidden /> <a className="link" href={o.website} target="_blank" rel="noopener noreferrer">{o.website.replace(/^https?:\/\//, '')}</a></li>}
              </ul>
            </div>
          </section>
          {hasLoc && (
            <section className="panel" style={{ overflow: 'hidden' }}>
              <NetworkMap origin={null} points={[{ id: o.id, lat: o.latitude!, lng: o.longitude!, label: o.name, verified: o.verificationStatus === 'verified', highlighted: true }]} height={240} />
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
