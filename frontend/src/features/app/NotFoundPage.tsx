import { Link } from 'react-router-dom';
import { Logo } from '../../components/brand/Logo';
import { usePageMeta } from '../../lib/meta';

export function NotFoundPage({ standalone }: { standalone?: boolean }) {
  usePageMeta('Page not found · PARTLINK', 'The page you are looking for does not exist or has moved.');
  const body = (
    <div className="empty-state" style={{ maxWidth: 520, margin: '4rem auto' }}>
      <span className="code">404</span>
      <h3>Page not found</h3>
      <p>The page you are looking for does not exist or has moved.</p>
      <div className="cluster">
        <Link className="btn btn--primary" to={standalone ? '/' : '/app'}>
          {standalone ? 'Back to home' : 'Back to overview'}
        </Link>
      </div>
    </div>
  );
  if (!standalone) return body;
  return (
    <div className="grid-bg" style={{ minHeight: '100vh', padding: 24 }}>
      <Link to="/" aria-label="PARTLINK home"><Logo height={22} /></Link>
      {body}
    </div>
  );
}
