import { Fragment, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronDown, ChevronRight, CircleAlert, CircleCheck, Info, Search, SlidersHorizontal } from 'lucide-react';
import { useSearch, type SearchInput } from '../../api/requests';
import { useMe } from '../../api/auth';
import type { MatchResult, MatchTier } from '../../api/types';
import { PageHeader } from '../../components/ui/PageHeader';
import { SpecEditor, specRowsToPayload, type SpecRow } from '../../components/ui/SpecEditor';
import { SpecComparisonTable } from '../../components/ui/DataDisplay';
import { StockConfidenceBadge, TierBadge, VerifiedMark } from '../../components/ui/Badges';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/ui/States';
import { CATEGORIES, CONDITION_LABEL, TIER, categoryLabel } from '../../lib/labels';
import { km, money, num } from '../../lib/format';

const TIERS: MatchTier[] = ['exact', 'specification', 'alternative', 'text'];
const DISTANCES = [25, 50, 100, 150, 300, 500];

export default function FindPartsPage() {
  const [params] = useSearchParams();
  const { data: me } = useMe();
  const initialText = params.get('q') ?? '';
  const [text, setText] = useState(initialText);
  const [manufacturer, setManufacturer] = useState('');
  const [category, setCategory] = useState('');
  const [conditions, setConditions] = useState<string[]>([]);
  const [distance, setDistance] = useState<string>('');
  const [quantity, setQuantity] = useState('');
  const [requireFull, setRequireFull] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [confirmedOnly, setConfirmedOnly] = useState(false);
  const [specs, setSpecs] = useState<SpecRow[]>([]);
  const [sort, setSort] = useState<NonNullable<SearchInput['sort']>>('relevance');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [submitted, setSubmitted] = useState<Omit<SearchInput, 'sort'> | null>(initialText ? { text: initialText, specs: [] } : null);

  const query = useMemo(() => (submitted ? { ...submitted, sort } : null), [submitted, sort]);
  const { data, isFetching, error, refetch } = useSearch(query);

  const runSearch = (e?: React.FormEvent) => {
    e?.preventDefault();
    setSubmitted({
      text: text.trim() || undefined,
      manufacturer: manufacturer.trim() || undefined,
      category: category || undefined,
      conditions: conditions.length ? conditions : undefined,
      maxDistanceKm: distance ? Number(distance) : undefined,
      quantity: quantity ? Number(quantity) : undefined,
      requireFullQuantity: requireFull,
      verifiedOnly,
      confirmedStockOnly: confirmedOnly,
      specs: specRowsToPayload(specs, true),
    });
    setFiltersOpen(false);
  };

  const toggleCondition = (c: string) => setConditions((xs) => (xs.includes(c) ? xs.filter((x) => x !== c) : [...xs, c]));
  const canRequest = me?.permissions.includes('requests.create');

  return (
    <>
      <PageHeader title="Find parts" subtitle="Search network inventory by part number, model or description, and constrain results with the specifications that decide fit." />

      <form className="finder" onSubmit={runSearch} role="search">
        <div className="finder__bar">
          <div className="input-group finder__main">
            <input className="input input--lg" placeholder="Part number, model or description — e.g. 6205-2RS1" value={text} onChange={(e) => setText(e.target.value)} aria-label="Part number, model or description" autoFocus />
            <Search className="lg" aria-hidden />
          </div>
          <input className="input input--lg finder__mfr" placeholder="Manufacturer" value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} aria-label="Manufacturer" />
          <select className="select input--lg finder__cat" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
            <option value="">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>{c.label}</option>
            ))}
          </select>
          <button type="submit" className="btn btn--primary btn--lg" disabled={isFetching}>
            {isFetching && <span className="spinner" aria-hidden />} Search
          </button>
        </div>

        <div className="finder__layout">
          <button type="button" className="btn finder__filter-toggle" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((o) => !o)}>
            <SlidersHorizontal /> Filters & specifications {specs.length > 0 && <span className="count-pill">{specs.length}</span>}
          </button>
          <aside className={`finder__filters${filtersOpen ? ' is-open' : ''}`} aria-label="Search filters">
            <fieldset className="filter-group">
              <legend>Condition</legend>
              {(['new', 'refurbished', 'used'] as const).map((c) => (
                <label key={c} className="check">
                  <input type="checkbox" checked={conditions.includes(c)} onChange={() => toggleCondition(c)} />
                  <span className="check__text">{CONDITION_LABEL[c]}</span>
                </label>
              ))}
            </fieldset>
            <div className="filter-group">
              <label className="field__label" htmlFor="f-dist">Distance from your site</label>
              <select id="f-dist" className="select" value={distance} onChange={(e) => setDistance(e.target.value)}>
                <option value="">Any distance</option>
                {DISTANCES.map((d) => (
                  <option key={d} value={d}>Within {d} km</option>
                ))}
              </select>
            </div>
            <div className="filter-group">
              <label className="field__label" htmlFor="f-qty">Quantity required</label>
              <input id="f-qty" className="input" type="number" min={1} inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
              <label className="check">
                <input type="checkbox" checked={requireFull} onChange={(e) => setRequireFull(e.target.checked)} disabled={!quantity} />
                <span className="check__text">Only listings that cover the full quantity</span>
              </label>
            </div>
            <fieldset className="filter-group">
              <legend>Trust</legend>
              <label className="check">
                <input type="checkbox" checked={verifiedOnly} onChange={(e) => setVerifiedOnly(e.target.checked)} />
                <span className="check__text">Verified businesses only</span>
              </label>
              <label className="check">
                <input type="checkbox" checked={confirmedOnly} onChange={(e) => setConfirmedOnly(e.target.checked)} />
                <span className="check__text">Recently confirmed stock only</span>
              </label>
            </fieldset>
            <div className="filter-group">
              <span className="field__label">Technical specifications</span>
              <p className="text-xs text-muted">Stated values that conflict exclude a listing. Use ± tolerance where a substitute is acceptable.</p>
              <SpecEditor rows={specs} onChange={setSpecs} withTolerance />
            </div>
            <button type="submit" className="btn btn--primary btn--block">Apply</button>
          </aside>

          <section className="finder__results" aria-live="polite" aria-busy={isFetching}>
            {!query ? (
              <EmptyState icon={<Search />} title="Search the network">
                Start with a manufacturer part number for exact matches, or a description plus a category and specifications to find compatible alternatives.
              </EmptyState>
            ) : error ? (
              <ErrorState error={error} onRetry={() => void refetch()} />
            ) : !data ? (
              <LoadingBlock label="Matching against network inventory…" />
            ) : (
              <Results data={data} sort={sort} onSort={setSort} canRequest={!!canRequest} submitted={submitted!} />
            )}
          </section>
        </div>
      </form>
    </>
  );
}

function Results({
  data,
  sort,
  onSort,
  canRequest,
  submitted,
}: {
  data: NonNullable<ReturnType<typeof useSearch>['data']>;
  sort: string;
  onSort: (s: NonNullable<SearchInput['sort']>) => void;
  canRequest: boolean;
  submitted: Omit<SearchInput, 'sort'>;
}) {
  const total = data.results.length;
  const requestLink = `/app/requests/new?${new URLSearchParams({
    ...(submitted.text ? { partName: submitted.text } : {}),
    ...(submitted.manufacturer ? { manufacturer: submitted.manufacturer } : {}),
    ...(submitted.category ? { category: submitted.category } : {}),
  }).toString()}`;

  return (
    <div className="stack">
      <div className="results-bar">
        <div className="results-bar__counts">
          <strong className="tabular">{num(total)}</strong> result{total === 1 ? '' : 's'}
          {TIERS.filter((t) => data.counts[t] > 0).map((t) => (
            <span key={t} className="results-bar__tier"><TierBadge tier={t} /> {data.counts[t]}</span>
          ))}
          {data.originLabel && <span className="text-xs text-muted">Distances from {data.originLabel} (straight line)</span>}
        </div>
        <label className="cluster text-sm">
          <span className="text-muted">Sort within tier</span>
          <select className="select" style={{ width: 'auto', height: 32 }} value={sort} onChange={(e) => onSort(e.target.value as NonNullable<SearchInput['sort']>)}>
            <option value="relevance">Best match</option>
            <option value="distance">Nearest</option>
            <option value="price">Lowest price</option>
            <option value="freshness">Most recently confirmed</option>
          </select>
        </label>
      </div>

      {total === 0 ? (
        <EmptyState
          icon={<Search />}
          title="No compatible listings found"
          actions={canRequest && <Link to={requestLink} className="btn btn--primary btn--sm">Raise a request instead</Link>}
        >
          {data.excludedCount > 0
            ? `${data.excludedCount} listing${data.excludedCount === 1 ? ' was' : 's were'} excluded because stated specifications conflict with your requirements.`
            : 'Try fewer constraints, a wider distance, or raise a request so suppliers can respond with stock not yet listed.'}
        </EmptyState>
      ) : (
        TIERS.filter((t) => data.results.some((r) => r.tier === t)).map((tier) => (
          <TierSection key={tier} tier={tier} rows={data.results.filter((r) => r.tier === tier)} />
        ))
      )}

      {data.excludedCount > 0 && total > 0 && (
        <details className="excluded">
          <summary>
            <CircleAlert aria-hidden /> {data.excludedCount} listing{data.excludedCount === 1 ? '' : 's'} excluded for technical conflicts
          </summary>
          <ul>
            {data.excluded.map((e) => (
              <li key={e.itemId}>
                <strong>{e.name}</strong> <span className="text-muted">· {e.supplier}</span>
                <div className="text-xs" style={{ color: 'var(--red-700)' }}>{e.reason}</div>
              </li>
            ))}
          </ul>
        </details>
      )}
      {canRequest && total > 0 && (
        <p className="text-sm text-muted">
          Need suppliers to confirm stock and quote? <Link to={requestLink} className="link">Raise a request</Link> — it is routed automatically to organizations holding matches.
        </p>
      )}
    </div>
  );
}

function TierSection({ tier, rows }: { tier: MatchTier; rows: MatchResult[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="tier-section">
      <header className="tier-section__head">
        <TierBadge tier={tier} />
        <span className="text-sm text-muted">{TIER[tier].description}</span>
      </header>
      <div className="table-wrap">
        <table className="table results-table">
          <thead>
            <tr>
              <th style={{ width: 28 }} aria-label="Expand" />
              <th>Part</th>
              <th>Condition</th>
              <th className="num">Free qty</th>
              <th>Supplier</th>
              <th className="num">Distance</th>
              <th className="num">Unit price</th>
              <th>Stock</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const isOpen = open === r.item.id;
              return (
                <Fragment key={r.item.id}>
                  <tr className={`is-clickable${isOpen ? ' is-open' : ''}`} onClick={() => setOpen(isOpen ? null : r.item.id)}>
                    <td>
                      <button type="button" className="btn btn--ghost btn--icon btn--sm" aria-expanded={isOpen} aria-label={`${isOpen ? 'Hide' : 'Show'} details for ${r.item.name}`} onClick={(e) => { e.stopPropagation(); setOpen(isOpen ? null : r.item.id); }}>
                        {isOpen ? <ChevronDown /> : <ChevronRight />}
                      </button>
                    </td>
                    <td>
                      <div className="cell-title">{r.item.name}</div>
                      <div className="cell-sub">
                        {r.item.manufacturer ?? 'Manufacturer not stated'}
                        {r.item.partNumber && <> · <span className="code">{r.item.partNumber}</span></>}
                        <span className="text-subtle"> · {categoryLabel(r.item.category)}</span>
                      </div>
                    </td>
                    <td>{CONDITION_LABEL[r.item.condition]}</td>
                    <td className="num">{num(r.item.quantityFree)} <span className="text-subtle text-xs">{r.item.unit}</span></td>
                    <td>
                      <div className="truncate" style={{ maxWidth: 220 }}>{r.supplier.name}</div>
                      <div className="cell-sub"><VerifiedMark status={r.supplier.verificationStatus} /> {r.supplier.city && <span>· {r.supplier.city}</span>}</div>
                    </td>
                    <td className="num">{km(r.distanceKm)}</td>
                    <td className="num">{money(r.item.priceMinor, r.item.currency)}</td>
                    <td><StockConfidenceBadge confidence={r.stockConfidence} /></td>
                  </tr>
                  {isOpen && (
                    <tr className="results-table__detail">
                      <td colSpan={8}>
                        <div className="match-detail">
                          <div>
                            <h4>Why this matched</h4>
                            <ul className="reasons">
                              {r.reasons.map((x, i) => (
                                <li key={i} className={`reason reason--${x.kind}`}>
                                  {x.kind === 'match' ? <CircleCheck aria-hidden /> : x.kind === 'warning' ? <CircleAlert aria-hidden /> : <Info aria-hidden />}
                                  {x.text}
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <h4>{r.specComparison.length ? 'Specification check' : 'Listed specifications'}</h4>
                            {r.specComparison.length ? (
                              <SpecComparisonTable rows={r.specComparison} />
                            ) : r.item.specs.length ? (
                              <div className="spec-chips">
                                {r.item.specs.map((s) => (
                                  <span key={s.key} className="spec-chip"><b>{s.label}</b><span>{s.value}{s.unit && !s.value.endsWith(s.unit) ? ` ${s.unit}` : ''}</span></span>
                                ))}
                              </div>
                            ) : (
                              <p className="text-sm text-muted">No specifications stated by the supplier.</p>
                            )}
                            <div className="cluster" style={{ marginTop: 'var(--s-4)' }}>
                              <Link to={`/app/parts/${r.item.id}`} className="btn btn--sm">View listing</Link>
                              <Link to={`/app/network/${r.supplier.id}`} className="btn btn--sm btn--ghost">Supplier profile</Link>
                              {r.item.minOrderQuantity > 1 && <span className="text-xs text-muted">Min. order {r.item.minOrderQuantity} {r.item.unit}</span>}
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
