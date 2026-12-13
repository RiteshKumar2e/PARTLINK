import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  Boxes,
  Building2,
  ClipboardList,
  FileText,
  LayoutGrid,
  Lock,
  LogOut,
  Map as MapIcon,
  Menu,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  Flag,
  Users,
} from 'lucide-react';
import { resendVerification, useLogout, useMe } from '../../api/auth';
import { useNotifications } from '../../api/network';
import type { Me, Permission } from '../../api/types';
import { Logo } from '../../components/brand/Logo';
import { VerifiedMark } from '../../components/ui/Badges';
import { useToast } from '../../components/ui/Toast';
import { ORG_TYPE_LABEL } from '../../lib/labels';
import { initials } from '../../lib/format';
import { isLocked, isOpenWhileLocked } from '../../lib/access';
import { VerificationRequest } from '../../components/account/VerificationRequest';

const COLLAPSED_KEY = 'pl_nav_collapsed';
const isDrawerLayout = () => window.matchMedia('(max-width: 1024px)').matches;

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ 'aria-hidden'?: boolean }>;
  permission?: Permission;
  end?: boolean;
}

function navFor(me: Me): { label: string; items: NavItem[] }[] {
  if (me.organization.type === 'platform') {
    return [
      {
        label: 'Administration',
        items: [
          { to: '/app/admin', label: 'Overview', icon: ShieldCheck, end: true },
          { to: '/app/admin/organizations', label: 'Organizations', icon: Building2 },
          { to: '/app/admin/users', label: 'Users', icon: Users },
          { to: '/app/admin/reports', label: 'Reported listings', icon: Flag },
          { to: '/app/admin/requests', label: 'Requests', icon: ClipboardList },
          { to: '/app/admin/transactions', label: 'Transactions', icon: Receipt },
          { to: '/app/admin/activity', label: 'Activity log', icon: Activity },
        ],
      },
      { label: 'Account', items: [{ to: '/app/suppliers', label: 'Network map', icon: MapIcon }, { to: '/app/settings', label: 'Settings', icon: Settings }] },
    ];
  }
  const isFactory = me.organization.type === 'factory';
  const items: NavItem[] = [
    { to: '/app', label: 'Overview', icon: LayoutGrid, end: true },
    { to: '/app/find', label: 'Find parts', icon: Search, permission: 'parts.search' },
    { to: '/app/inventory', label: me.organization.type === 'factory' ? 'My inventory' : 'Catalogue', icon: Boxes, permission: 'inventory.manage' },
    { to: '/app/requests', label: isFactory ? 'Requests' : 'Incoming requests', icon: ClipboardList, permission: 'requests.respond' },
    { to: '/app/quotations', label: 'Quotations', icon: FileText, permission: 'requests.respond' },
    { to: '/app/suppliers', label: isFactory ? 'Suppliers' : 'Network', icon: MapIcon, permission: 'network.view' },
    { to: '/app/transactions', label: 'Transactions', icon: Receipt },
    { to: '/app/analytics', label: 'Analytics', icon: BarChart3, permission: 'analytics.view' },
  ];
  return [
    { label: 'Workspace', items: items.filter((i) => !i.permission || me.permissions.includes(i.permission)) },
    { label: 'Account', items: [{ to: '/app/notifications', label: 'Notifications', icon: Bell }, { to: '/app/settings', label: 'Settings', icon: Settings }] },
  ];
}

export function AppShell() {
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);
  // Desktop: the menu button hides and shows the sidebar; the choice is remembered.
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === '1');
  const loc = useLocation();
  const nav = useNavigate();
  const logout = useLogout();
  const toast = useToast();
  const { data: notes } = useNotifications(true);
  const [search, setSearch] = useState('');

  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!me) return null;
  const unread = notes?.unreadCount ?? 0;
  const locked = isLocked(me);

  const toggleNav = () => {
    if (isDrawerLayout()) return setOpen(true);
    setCollapsed((c) => {
      localStorage.setItem(COLLAPSED_KEY, c ? '0' : '1');
      return !c;
    });
  };

  const resend = async () => {
    try {
      const r = await resendVerification();
      toast.success('Verification email sent. Check your inbox.');
      if (r.devVerificationUrl) console.info('[dev] verification link:', r.devVerificationUrl);
    } catch (e) {
      toast.error(e);
    }
  };

  return (
    <div className={`shell${open ? ' nav-open' : ''}${collapsed ? ' nav-collapsed' : ''}`}>
      <a href="#main" className="skip-link">Skip to content</a>
      <aside className="sidebar" aria-label="Primary">
        <Link to="/app" className="sidebar__brand" aria-label="PARTLINK overview">
          <Logo height={20} />
        </Link>
        <div className="sidebar__org">
          <span className="sidebar__org-name">{me.organization.name}</span>
          <span className="sidebar__org-meta">
            {ORG_TYPE_LABEL[me.organization.type]}
            {me.organization.type !== 'platform' && (
              <>
                <span aria-hidden>·</span>
                <VerifiedMark status={me.organization.verificationStatus} />
              </>
            )}
          </span>
        </div>
        <nav>
          {navFor(me).map((g) => (
            <div className="nav-group" key={g.label}>
              <div className="nav-group__label">{g.label}</div>
              {g.items.map((item) =>
                locked && !isOpenWhileLocked(item.to) ? (
                  <span key={item.to} className="nav-link nav-link--locked" aria-disabled="true" title="Opens once your account is verified">
                    <item.icon aria-hidden />
                    {item.label}
                    <Lock aria-hidden className="nav-link__lock" />
                  </span>
                ) : (
                <NavLink key={item.to} to={item.to} end={item.end} className="nav-link">
                  <item.icon aria-hidden />
                  {item.label}
                  {item.to === '/app/notifications' && unread > 0 && <span className="count-pill">{unread > 99 ? '99+' : unread}</span>}
                </NavLink>
                ),
              )}
            </div>
          ))}
        </nav>
        <div className="sidebar__footer">
          <div className="user-chip">
            <span className="avatar" aria-hidden>{initials(me.user.fullName)}</span>
            <div className="user-chip__text">
              <div className="user-chip__name truncate">{me.user.fullName}</div>
              <div className="user-chip__email truncate">{me.user.email}</div>
            </div>
            <button
              type="button"
              className="btn btn--ghost btn--icon btn--sm"
              aria-label="Sign out"
              title="Sign out"
              onClick={() => {
                // Leave /app first so the auth guard cannot redirect to /login when the session clears.
                nav('/', { replace: true });
                logout.mutate();
              }}
            >
              <LogOut />
            </button>
          </div>
        </div>
      </aside>
      <div className="scrim" onClick={() => setOpen(false)} aria-hidden />
      <div className="main">
        <header className="topbar">
          <button type="button" className="btn btn--ghost btn--icon topbar__menu" aria-label={collapsed ? 'Show navigation' : 'Toggle navigation'} aria-expanded={open || !collapsed} onClick={toggleNav}>
            <Menu />
          </button>
          {me.permissions.includes('parts.search') && !locked && (
            <form
              className="topbar__search input-group"
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                if (search.trim()) nav(`/app/find?q=${encodeURIComponent(search.trim())}`);
              }}
            >
              <input className="input" placeholder="Search part number or description" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search parts" />
              <Search aria-hidden />
            </form>
          )}
          <div className="topbar__actions">
            {me.organization.isDemo && <span className="badge badge--amber" title="Seeded demo organization for local development">Demo data</span>}
            <Link to="/app/notifications" className="btn btn--ghost btn--icon icon-btn-badge" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
              <Bell />
              {unread > 0 && <span className="dot" aria-hidden />}
            </Link>
          </div>
        </header>
        {!me.user.emailVerified ? (
          <div className="verify-banner" role="status">
            <span>Verify your email address to start using PARTLINK. We sent a link to {me.user.email}.</span>
            <button type="button" className="link-btn" onClick={resend}>Resend verification email</button>
          </div>
        ) : (
          locked && (
            <div className={`verify-banner${me.organization.verificationStatus === 'rejected' ? ' verify-banner--red' : ''}`} role="status">
              {me.organization.verificationStatus === 'rejected' ? (
                <span>
                  PARTLINK could not verify {me.organization.name}
                  {me.organization.verificationNote ? `: ${me.organization.verificationNote}` : '.'} Update your business details in{' '}
                  <Link to="/app/settings">Settings</Link>, then ask for a new review.
                </span>
              ) : (
                <span>PARTLINK is reviewing {me.organization.name}. Everything else opens once your business is verified; we will email you.</span>
              )}
              <VerificationRequest />
            </div>
          )
        )}
        <main id="main" className="content" tabIndex={-1}>
          {locked && !isOpenWhileLocked(loc.pathname) ? <Navigate to="/app" replace /> : <Outlet />}
        </main>
      </div>
    </div>
  );
}
