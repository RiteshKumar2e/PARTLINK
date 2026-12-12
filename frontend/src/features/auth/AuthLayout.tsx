import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../../components/brand/Logo';

export function AuthLayout({ title, subtitle, children, wide, footer }: { title: string; subtitle?: React.ReactNode; children: React.ReactNode; wide?: boolean; footer?: React.ReactNode }) {
  useEffect(() => {
    document.title = /PARTLINK/.test(title) ? title : `${title} · PARTLINK`;
  }, [title]);
  return (
    <div className="auth grid-bg">
      <header className="auth__top">
        <Link to="/" aria-label="PARTLINK home"><Logo height={22} /></Link>
      </header>
      <main className={`auth__card${wide ? ' auth__card--wide' : ''}`}>
        <div className="auth__head">
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {children}
      </main>
      {footer && <div className="auth__footer">{footer}</div>}
    </div>
  );
}
