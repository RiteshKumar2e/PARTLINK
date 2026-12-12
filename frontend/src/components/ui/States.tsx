import { AlertTriangle, CheckCircle2, Info, OctagonAlert } from 'lucide-react';
import { ApiError } from '../../api/client';

export function Spinner({ label }: { label?: string }) {
  return <span className="spinner" role="status" aria-label={label ?? 'Loading'} />;
}

export function LoadingBlock({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="loading-block">
      <Spinner label={label} /> {label}
    </div>
  );
}

export function EmptyState({ icon, title, children, actions }: { icon: React.ReactNode; title: string; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="empty-state">
      <div className="empty-state__icon" aria-hidden>
        {icon}
      </div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {actions && <div className="cluster">{actions}</div>}
    </div>
  );
}

export function Alert({ tone = 'info', title, children }: { tone?: 'info' | 'success' | 'warning' | 'danger'; title?: string; children?: React.ReactNode }) {
  const Icon = { info: Info, success: CheckCircle2, warning: AlertTriangle, danger: OctagonAlert }[tone];
  return (
    <div className={`alert alert--${tone}`} role={tone === 'danger' ? 'alert' : undefined}>
      <Icon aria-hidden />
      <div className="alert__body">
        {title && <div className="alert__title">{title}</div>}
        {children}
      </div>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : 'Something went wrong.';
  const notFound = error instanceof ApiError && error.status === 404;
  return (
    <Alert tone="danger" title={notFound ? 'Not found' : 'Could not load this data'}>
      <p>{notFound ? 'This record does not exist or you do not have access to it.' : message}</p>
      {onRetry && !notFound && (
        <button type="button" className="link-btn" onClick={onRetry} style={{ marginTop: 6 }}>
          Try again
        </button>
      )}
    </Alert>
  );
}
