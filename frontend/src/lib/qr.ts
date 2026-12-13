import qrcode from 'qrcode-generator';

const SITE = ((import.meta.env.VITE_SITE_URL as string | undefined) || '').replace(/\/$/, '');

/** Public address a part's QR label opens. Uses the live site even when printed from a local copy. */
export const partScanUrl = (code: string) => `${SITE || window.location.origin}/p/${encodeURIComponent(code)}`;

/** QR code as a single SVG path (one unit per module) with a 4-module quiet zone. */
export function qrPath(text: string): { size: number; path: string } {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4;
  let path = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) path += `M${c + quiet} ${r + quiet}h1v1h-1z`;
    }
  }
  return { size: n + quiet * 2, path };
}
