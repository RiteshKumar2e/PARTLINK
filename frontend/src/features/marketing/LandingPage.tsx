import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { Logo } from '../../components/brand/Logo';
import { HeroNetwork } from '../../components/illustrations/HeroNetwork';
import { LifecycleTrack, NetworkRings, PartDrawing } from '../../components/illustrations/Diagrams';
import { useMe } from '../../api/auth';

const STEPS = [
  { n: '01', title: 'List what is on your shelves', body: 'Factories, dealers and repair shops publish spare-part stock with part numbers, specifications, condition and a stock-verification date. Manual entry or CSV / Excel import.' },
  { n: '02', title: 'Raise a request when a line stops', body: 'Describe the part, the machine and the deadline. Add the dimensions or ratings that matter, with tolerances where substitutes are acceptable.' },
  { n: '03', title: 'Matching routes it to real stock', body: 'The matching engine checks part numbers and technical constraints against nearby inventory and notifies organizations holding a match.' },
  { n: '04', title: 'Compare quotations and close the loop', body: 'Suppliers confirm availability and quote. You compare offers side by side, accept one, and track fulfilment to receipt with a full audit trail.' },
];

const BENEFITS = [
  { k: 'Downtime', v: 'Search surplus stock held by nearby plants and dealers before falling back to long lead-time channels.' },
  { k: 'Technical accuracy', v: 'Specifications are compared in canonical units. A part with a conflicting dimension is excluded, whatever its name.' },
  { k: 'Honest availability', v: 'Each listing carries its last stock verification. Stale counts are flagged, never shown as confirmed stock.' },
  { k: 'Idle inventory', v: 'Slow-moving maintenance spares become visible to buyers who need them today, on terms the owner sets.' },
  { k: 'Accountability', v: 'Quotations, acceptance, dispatch and receipt are recorded once and seen identically by both organizations.' },
];

const ROLES = [
  { role: 'Factory', points: ['Publish surplus maintenance spares', 'Raise emergency requests', 'Compare quotations and accept offers', 'Track procurement to receipt'] },
  { role: 'Supplier / dealer', points: ['Maintain a searchable catalogue', 'Receive requests that match your stock', 'Quote with confirmed availability', 'Manage accepted orders'] },
  { role: 'Repair shop', points: ['List new, used and refurbished parts separately', 'State physical condition and test results', 'Respond to nearby requests'] },
];

export default function LandingPage() {
  const { data: me } = useMe();
  useEffect(() => {
    document.title = 'PARTLINK — Find the part. Keep production moving.';
  }, []);
  return (
    <div className="landing">
      <a href="#content" className="skip-link">Skip to content</a>
      <header className="mk-nav">
        <div className="mk-container mk-nav__inner">
          <Link to="/" aria-label="PARTLINK home"><Logo height={22} /></Link>
          <nav className="mk-nav__links" aria-label="Site">
            <a href="#how">How it works</a>
            <a href="#discovery">Discovery</a>
            <a href="#network">Network</a>
            <a href="#workflow">Procurement</a>
          </nav>
          <div className="mk-nav__actions">
            {me ? (
              <Link to="/app" className="btn btn--primary">Open workspace</Link>
            ) : (
              <>
                <Link to="/login" className="btn btn--ghost">Sign in</Link>
                <Link to="/register" className="btn btn--primary">Join the network</Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="content">
        <section className="hero grid-bg">
          <div className="mk-container hero__inner">
            <div className="hero__copy">
              <span className="eyebrow">Industrial procurement network</span>
              <h1 className="hero__title">
                The right part.
                <br />
                <span>Without the wait.</span>
              </h1>
              <p className="hero__lede">
                PARTLINK connects factories, industrial suppliers, dealers and repair shops so a stopped line can source a bearing, belt, sensor or motor from stock that already exists nearby — matched on part numbers and technical specifications, not guesswork.
              </p>
              <div className="hero__ctas">
                <Link to={me ? '/app/find' : '/register'} className="btn btn--primary btn--lg">
                  Find a part <ArrowRight />
                </Link>
                <Link to={me ? '/app' : '/register'} className="btn btn--lg">Join the network</Link>
              </div>
              <p className="hero__fine">For factories, industrial suppliers, dealers and repair shops.</p>
            </div>
            <div className="hero__art">
              <HeroNetwork />
            </div>
          </div>
        </section>

        <section id="how" className="mk-section">
          <div className="mk-container">
            <div className="mk-head">
              <span className="eyebrow">How PARTLINK works</span>
              <h2 className="mk-title">From stopped line to fitted part, in four recorded steps.</h2>
            </div>
            <ol className="steps">
              {STEPS.map((s) => (
                <li key={s.n} className="steps__item">
                  <span className="steps__n">{s.n}</span>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="discovery" className="mk-section mk-section--alt">
          <div className="mk-container mk-split">
            <div className="mk-split__text">
              <span className="eyebrow">Spare-part discovery</span>
              <h2 className="mk-title">Compatibility is a constraint, not a ranking score.</h2>
              <p className="mk-body">
                Search by manufacturer part number, model or description, then narrow by the dimensions and ratings that actually decide fit. Every result says why it matched and what is still unconfirmed.
              </p>
              <dl className="tier-list">
                <div><dt><span className="tier tier--exact">Exact match</span></dt><dd>Same normalized manufacturer part number with no stated conflicts.</dd></div>
                <div><dt><span className="tier tier--specification">Spec match</span></dt><dd>Every required specification is stated and within tolerance. Not presented as a verified equivalent.</dd></div>
                <div><dt><span className="tier tier--alternative">Potential alternative</span></dt><dd>Nothing conflicts, but key data is missing. Verify before buying.</dd></div>
                <div><dt><span className="tier tier--text">Excluded</span></dt><dd>A stated bore, voltage or seal type that violates the requirement removes the listing — whatever it is called.</dd></div>
              </dl>
            </div>
            <figure className="mk-figure">
              <PartDrawing />
              <figcaption>Requirements are normalized to canonical units: 1 in and 25.4 mm compare as equal; 25 mm and 30 mm never do.</figcaption>
            </figure>
          </div>
        </section>

        <section id="network" className="mk-section">
          <div className="mk-container mk-split mk-split--reverse">
            <figure className="mk-figure">
              <NetworkRings />
            </figure>
            <div className="mk-split__text">
              <span className="eyebrow">Industrial supplier network</span>
              <h2 className="mk-title">See who holds the part, how far away, and how fresh the count is.</h2>
              <p className="mk-body">The network map shows organizations around your site with their verification status, relevant listings, free quantity and when stock was last confirmed. Distances are straight-line; delivery terms come from the supplier, never from an estimate we invent.</p>
              <ul className="mk-checks">
                <li><Check aria-hidden /> Business verification by PARTLINK administrators</li>
                <li><Check aria-hidden /> Private inventory stays private — only network listings are discoverable</li>
                <li><Check aria-hidden /> Reserved stock is never offered twice</li>
              </ul>
            </div>
          </div>
        </section>

        <section id="workflow" className="mk-section mk-section--alt">
          <div className="mk-container">
            <div className="mk-head">
              <span className="eyebrow">Emergency procurement workflow</span>
              <h2 className="mk-title">One lifecycle, visible to both sides.</h2>
              <p className="mk-body">Requests move through a fixed lifecycle. Acceptance is transactional: one request produces exactly one procurement, and stock is reserved the moment you accept.</p>
            </div>
            <div className="mk-track"><LifecycleTrack /></div>
            <div className="workflow-cols">
              <div><h3>Request</h3><p>Part, quantity, urgency, required-by date, machine and acceptable conditions.</p></div>
              <div><h3>Quotation</h3><p>Price, quantity, condition, confirmed availability, validity and pickup or delivery terms.</p></div>
              <div><h3>Procurement</h3><p>Reserved stock, dispatch, receipt confirmation and an audit trail both parties share.</p></div>
            </div>
          </div>
        </section>

        <section className="mk-section">
          <div className="mk-container mk-split mk-split--top">
            <div className="mk-split__text">
              <span className="eyebrow">Platform benefits</span>
              <h2 className="mk-title">Built for maintenance teams, not marketplaces.</h2>
            </div>
            <dl className="benefits">
              {BENEFITS.map((b) => (
                <div key={b.k} className="benefits__row">
                  <dt>{b.k}</dt>
                  <dd>{b.v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="mk-section mk-section--alt">
          <div className="mk-container">
            <div className="mk-head">
              <span className="eyebrow">Business onboarding</span>
              <h2 className="mk-title">One account per organization. A role for every kind of business.</h2>
            </div>
            <div className="roles">
              {ROLES.map((r) => (
                <div key={r.role} className="roles__col">
                  <h3>{r.role}</h3>
                  <ul>
                    {r.points.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <ol className="onboard">
              <li><span>1</span> Register your organization and site location</li>
              <li><span>2</span> Verify your email; PARTLINK reviews your business</li>
              <li><span>3</span> Import inventory or raise your first request</li>
            </ol>
          </div>
        </section>

        <section className="mk-cta">
          <div className="mk-container mk-cta__inner">
            <div>
              <h2>Find the part. Keep production moving.</h2>
              <p>Join the network your neighbours’ spare parts are already on.</p>
            </div>
            <div className="cluster-lg">
              <Link to={me ? '/app/find' : '/register'} className="btn btn--accent btn--lg">Find a part</Link>
              <Link to={me ? '/app' : '/login'} className="btn btn--lg mk-cta__ghost">{me ? 'Open workspace' : 'Sign in'}</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="mk-footer">
        <div className="mk-container mk-footer__inner">
          <Logo height={18} />
          <span className="text-muted text-sm">Industrial spare-parts discovery & procurement network.</span>
          <span className="text-subtle text-xs">© {new Date().getFullYear()} PARTLINK</span>
        </div>
      </footer>
    </div>
  );
}
