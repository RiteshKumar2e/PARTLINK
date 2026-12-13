import { useMemo } from 'react';
import { Download, ExternalLink, Printer } from 'lucide-react';
import { partScanUrl, qrPath } from '../../lib/qr';

interface LabelPart {
  code: string;
  name: string;
  manufacturer: string | null;
  partNumber: string | null;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

function labelSvg(part: LabelPart, url: string): string {
  const { size, path } = qrPath(url);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}

/** Prints one label (QR + code + name) on its own page: fits a 50 × 30 mm sticker or plain paper. */
function printLabel(part: LabelPart, url: string) {
  const w = window.open('', '_blank', 'width=480,height=420');
  if (!w) return;
  const sub = [part.manufacturer, part.partNumber].filter(Boolean).join(' · ');
  w.document.write(`<!doctype html><html><head><title>${esc(part.code)} label</title><style>
    @page { size: 50mm 30mm; margin: 0; }
    html, body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #000; }
    .label { width: 50mm; height: 30mm; box-sizing: border-box; padding: 2mm; display: flex; gap: 2mm; align-items: center; }
    .label svg { width: 26mm; height: 26mm; flex: none; }
    .text { min-width: 0; display: flex; flex-direction: column; gap: 1mm; }
    .brand { font-size: 6pt; font-weight: 700; letter-spacing: 0.12em; }
    .code { font: 700 8.5pt 'Courier New', monospace; }
    .name { font-size: 7pt; line-height: 1.15; max-height: 3.5em; overflow: hidden; }
    .sub { font-size: 6pt; color: #333; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  </style></head><body><div class="label">${labelSvg(part, url)}<div class="text">
    <div class="brand">PARTLINK</div><div class="code">${esc(part.code)}</div>
    <div class="name">${esc(part.name)}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}
  </div></div><script>window.onload = () => { window.focus(); window.print(); };<\/script></body></html>`);
  w.document.close();
}

/** Saves a 1200 px PNG of the QR code with the part code underneath. */
async function downloadPng(part: LabelPart, url: string) {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(labelSvg(part, url))}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 1340;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, 1200, 1200);
  ctx.fillStyle = '#000';
  ctx.font = 'bold 72px "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(part.code, 600, 1290);
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `${part.code}.png`;
  a.click();
}

export function PartLabel({ part }: { part: LabelPart }) {
  const url = partScanUrl(part.code);
  const qr = useMemo(() => qrPath(url), [url]);
  return (
    <div className="part-label">
      <svg className="part-label__qr" viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges" role="img" aria-label={`QR code for ${part.code}`}>
        <rect width={qr.size} height={qr.size} fill="#fff" />
        <path d={qr.path} fill="#000" />
      </svg>
      <div className="part-label__body">
        <span className="part-label__code">{part.code}</span>
        <p className="text-sm text-muted">
          Scan with any phone camera to open this part&rsquo;s page: photos, specifications, stock and supplier.
        </p>
        <div className="cluster">
          <button type="button" className="btn btn--sm" onClick={() => printLabel(part, url)}>
            <Printer /> Print label
          </button>
          <button type="button" className="btn btn--sm" onClick={() => void downloadPng(part, url)}>
            <Download /> Download PNG
          </button>
          <a className="btn btn--sm btn--ghost" href={url} target="_blank" rel="noreferrer">
            <ExternalLink /> Open scan page
          </a>
        </div>
      </div>
    </div>
  );
}
