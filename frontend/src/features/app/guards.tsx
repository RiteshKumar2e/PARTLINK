import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { signedOutRecently, useMe } from '../../api/auth';
import type { Permission } from '../../api/types';
import { ErrorState, LoadingBlock } from '../../components/ui/States';

export function RequireAuth() {
  const { data: me, isLoading, error, refetch } = useMe();
  const loc = useLocation();
  if (isLoading) return <LoadingBlock label="Loading your workspace…" />;
  if (error) return <div style={{ padding: 32 }}><ErrorState error={error} onRetry={() => void refetch()} /></div>;
  if (!me) return <Navigate to={signedOutRecently() ? "/" : `/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return <Outlet />;
}

export function RedirectIfAuthed() {
  const { data: me, isLoading } = useMe();
  if (isLoading) return <LoadingBlock />;
  if (me) return <Navigate to="/app" replace />;
  return <Outlet />;
}

/** UI-level gate. The API enforces the same permission server-side. */
export function RequirePermission({ permission }: { permission: Permission }) {
  const { data: me } = useMe();
  if (!me?.permissions.includes(permission)) return <Navigate to="/app" replace />;
  return <Outlet />;
}

export function useCan() {
  const { data: me } = useMe();
  return (p: Permission) => Boolean(me?.permissions.includes(p));
}
