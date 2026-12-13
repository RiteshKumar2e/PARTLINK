import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { MapPin, Search } from 'lucide-react';
import { useNetwork } from '../../api/network';
import { useAreas } from '../../api/areas';
import type { NetworkOrg } from '../../api/types';
import { PageHeader } from '../../components/ui/PageHeader';
import { VerifiedMark } from '../../components/ui/Badges';
import { NetworkMap, type MapPoint } from '../../components/map/NetworkMap';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/ui/States';
import { CATEGORIES, ORG_TYPE_LABEL } from '../../lib/labels';
import { km, num, relative } from '../../lib/format';

const RADII = [25, 50, 100, 150, 300, 500];

export default function SuppliersPage() {
  const [params, setParams] = useSearchParams();
  const radiusKm = Number(params.get('radius') ?? 150);
  const category = params.get('category') ?? undefined;
  const type = params.get('type') ?? undefined;
  const verifiedOnly = params.get('verified') === 'true' ? ('true' as const) : undefined;
  const q = params.get('q') ?? undefined;
  const area = params.get('area') ?? undefined;
  const { data: areas } = useAreas();
  const [text, setText] = useState(q ?? '');
  const [active, setActive] = useState<string | null>(null);
  const nav = useNavigate();
  const { data, isLoading, error, refetch, isFetching } = useNetwork({ radiusKm, category, type, verifiedOnly, q, area });

  const set = (k: string, v?: string) => {
    const n = new URLSearchParams(params);
    if (v) n.set(k, v);
    else n.delete(k);
    setParams(n, { replace: true });
  };

  const orgs = data?.organizations ?? [];
  // The PARTLINK admin organization has no site: it sees the whole network, without radius or distances.
  const wholeNetwork = data != null && data.origin == null;
  const points: MapPoint[] = useMemo(
    () =>
      orgs
        .filter((o): o is NetworkOrg & { latitude: number; longitude: number } => o.latitude != null && o.longitude != null)
        .map((o) => ({
          id: o.id,
          lat: o.latitude,
          lng: o.longitude,
          label: o.name,
          sublabel: `${ORG_TYPE_LABEL[o.type]} · ${o.listings} listing${o.listings === 1 ? '' : 's'}${o.distanceKm != null ? ` · ${km(o.distanceKm)}` : ''}`,
          verified: o.verificationStatus === 'verified',
          highlighted: o.id === active,
        })),
    [orgs, active],
  );

  return (
    <>
      <PageHeader
        title={wholeNetwork ? 'Network map' : 'Supplier network'}
        subtitle={
          wholeNetwork
            ? 'Every organization on PARTLINK, at its registered location.'
            : 'Organizations with network-visible stock around your site. Distances are straight-line from your registered location.'
        }
      />
      <div className="table-toolbar">
        <form className="input-group" role="search" onSubmit={(e) => { e.preventDefault(); set('q', text.trim() || undefined); }}>
          <input className="input" placeholder="Part name, number or manufacturer" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => set('q', text.trim() || undefined)} aria-label="Filter by stocked part" />
          <Search aria-hidden />
        </form>
        {!wholeNetwork && (
          <select className="select" value={radiusKm} onChange={(e) => set('radius', e.target.value)} aria-label="Radius">
            {RADII.map((r) => <option key={r} value={r}>Within {r} km</option>)}
          </select>
        )}
        <select className="select" value={category ?? ''} onChange={(e) => set('category', e.target.value || undefined)} aria-label="Category">
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
        <select className="select" value={type ?? ''} onChange={(e) => set('type', e.target.value || undefined)} aria-label="Organization type">
          <option value="">All types</option>
          <option value="supplier">Suppliers</option>
          <option value="repair_shop">Repair shops</option>
          <option value="factory">Factories</option>
        </select>
        {(areas?.length ?? 0) > 0 && (
          <select className="select" value={area ?? ''} onChange={(e) => set('area', e.target.value || undefined)} aria-label="Industrial area">
            <option value="">All industrial areas</option>
            {areas!.map((a) => <option key={a.name} value={a.name}>{a.name} ({a.businesses})</option>)}
          </select>
        )}
        <label className="check text-sm">
          <input type="checkbox" checked={!!verifiedOnly} onChange={(e) => set('verified', e.target.checked ? 'true' : undefined)} />
          <span className="check__text">Verified only</span>
        </label>
      </div>
      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : (
        <div className="network-layout">
          <div className="network-map panel">
            <NetworkMap
              origin={data?.origin ? { lat: data.origin.lat, lng: data.origin.lng, label: data.origin.name } : null}
              radiusKm={radiusKm}
              points={points}
              onSelect={(id) => {
                setActive(id);
                document.getElementById(`org-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
              }}
              height={560}
            />
            <div className="map-legend">
              {!wholeNetwork && <span><i className="map-pin map-pin--origin" /> Your site</span>}
              <span><i className="map-pin map-pin--verified" /> Verified</span>
              <span><i className="map-pin map-pin--unverified" /> Unverified</span>
            </div>
          </div>
          <div className="network-list panel" aria-busy={isFetching}>
            <header className="panel__header">
              <h2 className="panel__title">{orgs.length} organization{orgs.length === 1 ? '' : 's'}</h2>
              <span className="text-sm text-muted">{wholeNetwork ? 'A to Z' : 'nearest first'}</span>
            </header>
            {orgs.length === 0 ? (
              <EmptyState icon={<MapPin />} title="No organizations found">{wholeNetwork ? 'Clear the filters.' : 'Widen the radius or clear the filters.'}</EmptyState>
            ) : (
              <ul className="org-list">
                {orgs.map((o) => (
                  <li key={o.id} id={`org-${o.id}`}>
                    <button
                      type="button"
                      className={`org-row${o.id === active ? ' is-active' : ''}`}
                      onMouseEnter={() => setActive(o.id)}
                      onFocus={() => setActive(o.id)}
                      onClick={() => nav(`/app/network/${o.id}`)}
                    >
                      <span className="org-row__main">
                        <span className="org-row__name">{o.name}</span>
                        <span className="org-row__meta">{ORG_TYPE_LABEL[o.type]} · {o.industrialArea ?? o.city ?? '—'}</span>
                        <span className="org-row__stats">
                          <span>{num(o.listings)} listings</span>
                          <span>{num(o.unitsFree)} units free</span>
                          <span>{o.lastStockVerifiedAt ? `stock confirmed ${relative(o.lastStockVerifiedAt)}` : 'stock not confirmed'}</span>
                        </span>
                      </span>
                      <span className="org-row__side">
                        <span className="org-row__distance">{km(o.distanceKm)}</span>
                        <VerifiedMark status={o.verificationStatus} compact />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
      <p className="text-xs text-subtle" style={{ marginTop: 'var(--s-4)' }}>
        Looking for a specific part? <Link to="/app/find" className="link">Find Parts</Link> ranks listings by match quality, not only distance.
      </p>
    </>
  );
}
