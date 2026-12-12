import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { MarketingFooter, MarketingHeader } from '../marketing/MarketingChrome';
import { usePageMeta } from '../../lib/meta';

/** Shared frame for legal documents: site chrome, readable measure, in-page anchors. */
export function LegalLayout({ title, description, updated, children }: { title: string; description: string; updated: string; children: React.ReactNode }) {
  usePageMeta(`${title} · PARTLINK`, description);
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [hash]);
  return (
    <div className="landing">
      <a href="#content" className="skip-link">Skip to content</a>
      <MarketingHeader />
      <main id="content" className="mk-container legal">
        <header className="legal__header">
          <p className="eyebrow">Legal</p>
          <h1>{title}</h1>
          <p className="legal__updated">Last updated {updated}</p>
        </header>
        <article className="legal__body">{children}</article>
      </main>
      <MarketingFooter />
    </div>
  );
}
