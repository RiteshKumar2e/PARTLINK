/**
 * Cookie consent and optional analytics.
 * PARTLINK itself sets one strictly necessary cookie (the sign-in session). Analytics is off unless
 * VITE_PLAUSIBLE_DOMAIN is configured, and even then loads only after the visitor allows it.
 */
const KEY = 'pl_consent';
const EVENT = 'pl-consent-change';

export type Consent = 'analytics' | 'essential';

export const ANALYTICS_DOMAIN = (import.meta.env.VITE_PLAUSIBLE_DOMAIN as string | undefined)?.trim() || null;
const ANALYTICS_SRC = (import.meta.env.VITE_PLAUSIBLE_SRC as string | undefined)?.trim() || 'https://plausible.io/js/script.js';

export function readConsent(): Consent | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'analytics' || v === 'essential' ? v : null;
  } catch {
    return null;
  }
}

export function saveConsent(v: Consent): void {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* storage unavailable (private mode): the choice lasts for this page view */
  }
  window.dispatchEvent(new Event(EVENT));
  if (v === 'analytics') loadAnalytics();
}

/** Forget the stored choice so the notice is shown again. */
export function resetConsent(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function onConsentChange(cb: () => void): () => void {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

let loaded = false;
/** Injects the analytics script once, only when configured and allowed. */
export function loadAnalytics(): void {
  if (loaded || !ANALYTICS_DOMAIN || readConsent() !== 'analytics') return;
  loaded = true;
  const s = document.createElement('script');
  s.defer = true;
  s.src = ANALYTICS_SRC;
  s.dataset.domain = ANALYTICS_DOMAIN;
  document.head.appendChild(s);
}
