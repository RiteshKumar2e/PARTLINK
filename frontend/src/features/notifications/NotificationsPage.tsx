import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { useMarkRead, useNotifications } from '../../api/network';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/ui/States';
import { dateTime, relative } from '../../lib/format';

export default function NotificationsPage() {
  const { data, isLoading, error, refetch } = useNotifications();
  const mark = useMarkRead();
  return (
    <>
      <PageHeader
        title="Notifications"
        subtitle="Matches, quotations and transaction updates for your organization."
        actions={!!data?.unreadCount && (
          <button type="button" className="btn" onClick={() => mark.mutate('all')} disabled={mark.isPending}><CheckCheck /> Mark all read</button>
        )}
      />
      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data!.items.length === 0 ? (
        <EmptyState icon={<Bell />} title="You are all caught up">New matches, quotations and status changes will appear here.</EmptyState>
      ) : (
        <ul className="panel notification-list">
          {data!.items.map((n) => {
            const body = (
              <>
                <span className="notification__dot" aria-hidden />
                <span className="notification__main">
                  <span className="notification__title">{n.title}</span>
                  {n.body && <span className="notification__body">{n.body}</span>}
                </span>
                <time className="notification__time" dateTime={n.createdAt} title={dateTime(n.createdAt)}>{relative(n.createdAt)}</time>
              </>
            );
            const cls = `notification${n.readAt ? '' : ' is-unread'}`;
            const markOne = () => { if (!n.readAt) mark.mutate([n.id]); };
            return (
              <li key={n.id}>
                {n.link ? <Link to={n.link} className={cls} onClick={markOne}>{body}</Link> : <button type="button" className={cls} onClick={markOne}>{body}</button>}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
