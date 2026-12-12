import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ANALYTICS_DOMAIN, loadAnalytics, onConsentChange, readConsent, saveConsent } from '../../lib/consent';

/** Cookie notice. Asks for consent only when optional analytics is configured. */
export function CookieNotice() {
  const [choice, setChoice] = useState(readConsent);

  useEffect(() => {
    loadAnalytics();
    return onConsentChange(() => setChoice(readConsent()));
  }, []);

  if (choice) return null;

  return (
    <section className="cookie-notice" role="region" aria-label="Cookie notice">
      <p className="cookie-notice__text">
        {ANALYTICS_DOMAIN ? (
          <>PARTLINK uses one essential cookie to keep you signed in. With your permission we also collect anonymous usage statistics to improve the product.</>
        ) : (
          <>PARTLINK uses one essential cookie to keep you signed in. No advertising or tracking cookies are used.</>
        )}{' '}
        <Link to="/privacy#cookies" className="link">Cookie details</Link>
      </p>
      <div className="cookie-notice__actions">
        {ANALYTICS_DOMAIN ? (
          <>
            <button type="button" className="btn btn--sm" onClick={() => saveConsent('essential')}>Essential only</button>
            <button type="button" className="btn btn--sm btn--primary" onClick={() => saveConsent('analytics')}>Allow analytics</button>
          </>
        ) : (
          <button type="button" className="btn btn--sm btn--primary" onClick={() => saveConsent('essential')}>Got it</button>
        )}
      </div>
    </section>
  );
}
