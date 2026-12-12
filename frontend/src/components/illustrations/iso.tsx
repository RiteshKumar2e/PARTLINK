/** Minimal isometric drawing kit for PARTLINK illustrations (SVG, no raster assets). */
const C = Math.cos(Math.PI / 6);
const S = 0.5;

export interface IsoCfg {
  scale: number;
  ox: number;
  oy: number;
}

export const project = (cfg: IsoCfg, x: number, y: number, z = 0): [number, number] => [
  cfg.ox + (x - y) * C * cfg.scale,
  cfg.oy + (x + y) * S * cfg.scale - z * cfg.scale,
];

const pts = (cfg: IsoCfg, list: [number, number, number][]) => list.map(([x, y, z]) => project(cfg, x, y, z).map((n) => n.toFixed(1)).join(',')).join(' ');

export type Tone = 'paper' | 'stone' | 'accent' | 'ink';
const FACES: Record<Tone, [string, string, string]> = {
  paper: ['#ffffff', '#e9e9e3', '#d9d9d1'],
  stone: ['#f1f1ec', '#dcdcd4', '#c9c9c0'],
  accent: ['#3a9468', '#1f6f4a', '#185a3c'],
  ink: ['#3a3e45', '#24272c', '#14161a'],
};
const EDGE = '#8f9399';

export function Box({ cfg, x, y, z = 0, w, d, h, tone = 'paper', stroke = true }: { cfg: IsoCfg; x: number; y: number; z?: number; w: number; d: number; h: number; tone?: Tone; stroke?: boolean }) {
  const [top, left, right] = FACES[tone];
  const sw = stroke ? 0.6 : 0;
  const sc = tone === 'accent' ? '#134a32' : tone === 'ink' ? '#14161a' : EDGE;
  return (
    <g strokeWidth={sw} stroke={sc} strokeLinejoin="round">
      <polygon fill={left} points={pts(cfg, [[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]])} />
      <polygon fill={right} points={pts(cfg, [[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]])} />
      <polygon fill={top} points={pts(cfg, [[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]])} />
    </g>
  );
}

export function FloorRect({ cfg, x, y, w, d, dashed, fill = 'none', stroke = '#b5b7b3' }: { cfg: IsoCfg; x: number; y: number; w: number; d: number; dashed?: boolean; fill?: string; stroke?: string }) {
  return <polygon points={pts(cfg, [[x, y, 0], [x + w, y, 0], [x + w, y + d, 0], [x, y + d, 0]])} fill={fill} stroke={stroke} strokeWidth={0.8} strokeDasharray={dashed ? '4 4' : undefined} />;
}

export function FloorPath({ cfg, points, stroke = "#b5b7b3", width = 1, dashed, z = 0, className }: { cfg: IsoCfg; points: [number, number][]; stroke?: string; width?: number; dashed?: boolean; z?: number; className?: string }) {
  const d = points.map(([x, y], i) => `${i ? 'L' : 'M'}${project(cfg, x, y, z).map((n) => n.toFixed(1)).join(' ')}`).join(' ');
  return <path className={className} d={d} fill="none" stroke={stroke} strokeWidth={width} strokeDasharray={dashed ? '5 5' : undefined} strokeLinecap="round" strokeLinejoin="round" />;
}

/** Numbered label tag in the style of a technical drawing callout. */
export function Tag({ cfg, at, n, label, accent, dx = 0, dy = -34 }: { cfg: IsoCfg; at: [number, number, number]; n: string; label: string; accent?: boolean; dx?: number; dy?: number }) {
  const [px, py] = project(cfg, ...at);
  const w = 30 + label.length * 6.6;
  const tx = px + dx - w / 2;
  const ty = py + dy - 13;
  return (
    <g>
      <line x1={px} y1={py} x2={px + dx} y2={py + dy + 13} stroke="#8f9399" strokeWidth={0.8} />
      <circle cx={px} cy={py} r={1.8} fill="#14161a" />
      <rect x={tx} y={ty} width={w} height={26} rx={4} fill="#ffffff" stroke="#cfcfc6" />
      <rect x={tx + 5} y={ty + 5} width={20} height={16} rx={2} fill={accent ? '#1f6f4a' : '#f1f1ec'} />
      <text x={tx + 15} y={ty + 16.5} textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize={10} fill={accent ? '#ffffff' : '#646870'}>
        {n}
      </text>
      <text x={tx + 31} y={ty + 17} fontFamily="IBM Plex Sans, sans-serif" fontSize={12} fontWeight={500} fill="#14161a">
        {label}
      </text>
    </g>
  );
}
