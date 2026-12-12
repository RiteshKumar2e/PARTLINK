import { useEffect, useId, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { Logo } from '../../components/brand/Logo';
import { useMe } from '../../api/auth';
import { CONTACT_EMAIL } from '../../lib/meta';

const SECTIONS = [
  { id: 'how', label: 'How it works' },
  { id: 'discovery', label: 'Discovery' },
  { id: 'network', label: 'Network' },
  { id: 'workflow', label: 'Procurement' },
];

/** Site header for public pages, with a collapsible menu on small screens. */
export function MarketingHeader() {
  const { data: me } = useMe();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const onHome = loc.pathname === '/';
  const href = (id: string) => (onHome ? `#${id}` : `/#${id}`);

  useEffect(() => setOpen(false), [loc.pathname, loc.hash]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const actions = me ? (
    <Link to="/app" className="btn btn--primary">Open workspace</Link>
  ) : (
    <>
      <Link to="/login" className="btn btn--ghost">Sign in</Link>
      <Link to="/register" className="btn btn--primary">Join the network</Link>
    </>
  );

  return (
    <header className={`mk-nav${open ? ' is-open' : ''}`}>
      <div className="mk-container mk-nav__inner">
        <Link to="/" aria-label="PARTLINK home"><Logo height={22} /></Link>
        <nav className="mk-nav__links" aria-label="Site">
          {SECTIONS.map((s) => <a key={s.id} href={href(s.id)}>{s.label}</a>)}
        </nav>
        <div className="mk-nav__actions">{actions}</div>
        <button
          type="button"
          className="btn btn--ghost btn--icon mk-nav__toggle"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </div>
      <div id={panelId} className="mk-nav__panel" hidden={!open}>
        <nav className="mk-container mk-nav__panel-links" aria-label="Site (mobile)">
          {SECTIONS.map((s) => <a key={s.id} href={href(s.id)} onClick={() => setOpen(false)}>{s.label}</a>)}
        </nav>
        <div className="mk-container mk-nav__panel-actions">{actions}</div>
      </div>
    </header>
  );
}

/** Site footer with legal links and the public contact address. */
export function MarketingFooter() {
  return (
    <footer className="mk-footer">
      <div className="mk-container mk-footer__inner">
        <div className="mk-footer__brand">
          <Logo height={18} />
          <span className="text-muted text-sm">Industrial spare-parts discovery &amp; procurement network.</span>
        </div>
        <nav className="mk-footer__links" aria-label="Legal">
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
          <Link to="/privacy#cookies">Cookies</Link>
          {CONTACT_EMAIL && <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>}
        </nav>
        <span className="text-subtle text-xs">© {new Date().getFullYear()} PARTLINK</span>
      </div>
    </footer>
  );
}
