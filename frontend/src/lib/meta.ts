import { useEffect } from 'react';

export const SITE_NAME = 'PARTLINK';
export const DEFAULT_DESCRIPTION =
  'PARTLINK is an industrial spare-parts network: find bearings, belts, motors and sensors in stock nearby, compare quotations and keep production running.';

function setMeta(selector: string, attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

/** Sets the document title and description (plus their Open Graph equivalents) for a page. */
export function usePageMeta(title: string, description: string = DEFAULT_DESCRIPTION) {
  useEffect(() => {
    document.title = title;
    setMeta('meta[name="description"]', 'name', 'description', description);
    setMeta('meta[property="og:title"]', 'property', 'og:title', title);
    setMeta('meta[property="og:description"]', 'property', 'og:description', description);
  }, [title, description]);
}

/** Public contact address, configured per deployment (VITE_CONTACT_EMAIL). */
export const CONTACT_EMAIL = (import.meta.env.VITE_CONTACT_EMAIL as string | undefined)?.trim() || null;
