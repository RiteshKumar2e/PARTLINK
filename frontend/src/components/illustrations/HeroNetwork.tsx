import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { Box, FloorPath, FloorRect, project, type IsoCfg } from './iso';

/**
 * Interactive hero: one emergency request moving through the full PARTLINK lifecycle.
 * 01 Request → 02 Matching → 03 Quotations → 04 Accepted (PO) → 05 Fulfilment → 06 Completed.
 * Stages auto-advance; labels, drawings and the progress track are all clickable.
 */

const STAGE_MS = 3800;

interface Stage {
  n: string;
  label: string;
  track: string;
  title: string;
  log: string;
}

const STAGES: Stage[] = [
  { n: '01', label: 'Factory · line down', track: 'Request', title: 'Line down', log: 'Critical request raised · 4 × 6205-2RS1 · needed by 14:00' },
  { n: '02', label: 'Discovery', track: 'Matching', title: 'Matching', log: '38 listings checked · 3 exact · 2 excluded on seal type' },
  { n: '03', label: 'Supplier · quotes', track: 'Quotes', title: 'Quotations in', log: '3 suppliers quoted · stock confirmed today · nearest 6.2 km' },
  { n: '04', label: 'Procurement · PO', track: 'Accepted', title: 'Quotation accepted', log: 'PO-4F21 created · 4 units reserved · other quotes closed' },
  { n: '05', label: 'Fulfilment', track: 'Fulfilment', title: 'In fulfilment', log: 'Packed and dispatched · pickup confirmed by the buyer' },
  { n: '06', label: 'Line running', track: 'Completed', title: 'Completed', log: 'Part received and fitted · line restarted · audit trail closed' },
];

const cfg: IsoCfg = { scale: 17, ox: 340, oy: 78 };

function usePrefersReducedMotion() {
  const [reduced] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  return reduced;
}

function StageTag({
  at,
  index,
  active,
  dx,
  dy,
  onSelect,
}: {
  at: [number, number, number];
  index: number;
  active: boolean;
  dx: number;
  dy: number;
  onSelect: (i: number) => void;
}) {
  const s = STAGES[index]!;
  const [px, py] = project(cfg, ...at);
  const w = 36 + s.label.length * 7.4;
  const tx = px + dx - w / 2;
  const ty = py + dy - 15;
  return (
    <g
      className={`hn-tag${active ? ' is-active' : ''}`}
      role="button"
      tabIndex={0}
      aria-pressed={active}
      aria-label={`Stage ${s.n}: ${s.label}`}
      onClick={() => onSelect(index)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(index);
        }
      }}
    >
      <line x1={px} y1={py} x2={px + dx} y2={dy < 0 ? ty + 30 : ty} className="hn-tag__leader" />
      <circle cx={px} cy={py} r={1.8} className="hn-tag__dot" />
      <rect x={tx} y={ty} width={w} height={30} rx={5} className="hn-tag__box" />
      <rect x={tx + 6} y={ty + 6} width={22} height={18} rx={3} className="hn-tag__num-bg" />
      <text x={tx + 17} y={ty + 19} textAnchor="middle" className="hn-tag__num">{s.n}</text>
      <text x={tx + 35} y={ty + 19.5} className="hn-tag__label">{s.label}</text>
    </g>
  );
}

export function HeroNetwork() {
  const reduced = usePrefersReducedMotion();
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(!reduced);
  const progress = useRef(0);
  const fill = useRef<HTMLSpanElement | null>(null);

  const paint = () => {
    if (fill.current) fill.current.style.transform = `scaleX(${Math.min(progress.current, 1)})`;
  };

  const select = useCallback((i: number) => {
    progress.current = 0;
    setActive(i);
  }, []);

  // One clock drives both stage changes and the progress bar, so pausing resumes exactly where it stopped.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = document.hidden ? 0 : now - last;
      last = now;
      progress.current += dt / STAGE_MS;
      if (progress.current >= 1) {
        progress.current = 0;
        setActive((a) => (a + 1) % STAGES.length);
      }
      paint();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const stage = STAGES[active]!;
  // The factory opens the loop (line down) and closes it (line running again).
  const st = (i: number) => `hn-stage${active === i || (i === 0 && active === 5) ? ' is-active' : ''}`;
  const route = (i: number) => `hn-route${active === i ? ' is-active' : ''}`;
  const groupProps = (i: number) => ({ className: st(i), onClick: () => select(i) });

  return (
    <div className={`hero-network${reduced ? ' is-reduced' : ''}`}>
      <svg viewBox="0 0 660 430" className="hero-illustration" role="group" aria-labelledby="hero-ill-title hero-ill-desc">
        <title id="hero-ill-title">How a spare part moves through PARTLINK</title>
        <desc id="hero-ill-desc">
          Interactive isometric diagram in four stages: a factory with a stopped line raises a request, discovery matches it to nearby stock, a supplier confirms and is accepted, and the part is dispatched back to the factory.
        </desc>

        {/* Network boundary and faint secondary nodes */}
        <FloorRect cfg={cfg} x={-2.5} y={-3.4} w={22} d={21.4} dashed stroke="#cfcfc6" />
        <g className="hn-faint">
          <Box cfg={cfg} x={16.5} y={11} w={2.6} d={2.6} h={0.4} tone="stone" />
        </g>
        <FloorPath cfg={cfg} points={[[13.5, 12.5], [16.5, 12.5]]} stroke="#cfcfc6" dashed />

        {/* Routes: each one belongs to the stage that travels it */}
        <FloorPath cfg={cfg} className={route(0)} points={[[5, 12], [8.5, 12]]} stroke="#b5b7b3" width={1.6} />
        <FloorPath cfg={cfg} className={route(1)} points={[[11, 8.5], [11, 3], [13.5, 3]]} stroke="#b5b7b3" width={1.6} />
        <FloorPath cfg={cfg} className={route(2)} points={[[15, 0.5], [15, -1.4], [10.6, -1.4]]} stroke="#b5b7b3" width={1.6} />
        <FloorPath cfg={cfg} className={route(3)} points={[[7.4, -1.4], [6.6, -1.4], [6.6, 2], [6, 2]]} stroke="#b5b7b3" width={1.6} />
        <FloorPath cfg={cfg} className={route(4)} points={[[2, 2], [1, 2], [1, 9]]} stroke="#b5b7b3" width={1.6} />

        {/* 01 / 06 Factory */}
        <g {...groupProps(0)}>
          <Box cfg={cfg} x={-1} y={9} w={6} d={6} h={0.6} />
          <Box cfg={cfg} x={-0.2} y={9.8} w={4.4} d={2.8} h={2.8} z={0.6} />
          <Box cfg={cfg} x={-0.2} y={12.9} w={2.4} d={1.6} h={1.4} z={0.6} tone="stone" />
          <Box cfg={cfg} x={2.6} y={13} w={1.3} d={1.3} h={1} z={0.6} tone="accent" />
        </g>

        {/* 02 Discovery — matching engine */}
        <g {...groupProps(1)}>
          <Box cfg={cfg} x={8.5} y={8.5} w={5} d={5} h={0.6} />
          <Box cfg={cfg} x={9.5} y={9.5} w={3} d={3} h={0.5} z={0.6} tone="stone" />
          <Box cfg={cfg} x={10.1} y={10.1} w={1.8} d={1.8} h={1.8} z={1.1} tone="ink" />
          <Box cfg={cfg} x={10.55} y={10.55} w={0.9} d={0.9} h={0.5} z={2.9} tone="accent" />
        </g>

        {/* 03 Supplier — stock racks */}
        <g {...groupProps(2)}>
          <Box cfg={cfg} x={13.5} y={0.5} w={5} d={5} h={0.6} />
          <Box cfg={cfg} x={14.1} y={1.1} w={3.8} d={0.9} h={2.4} z={0.6} />
          <Box cfg={cfg} x={14.1} y={2.6} w={3.8} d={0.9} h={2.4} z={0.6} />
          <Box cfg={cfg} x={14.1} y={4.1} w={1.2} d={0.9} h={0.9} z={0.6} tone="accent" />
        </g>

        {/* 04 Procurement — stacked purchase-order sheets with an approval stamp */}
        <g {...groupProps(3)}>
          <Box cfg={cfg} x={7.4} y={-2.8} w={3.2} d={2.8} h={0.4} />
          <Box cfg={cfg} x={7.9} y={-2.3} w={2.2} d={1.8} h={0.25} z={0.4} tone="stone" />
          <Box cfg={cfg} x={7.9} y={-2.3} w={2.2} d={1.8} h={0.25} z={0.7} />
          <Box cfg={cfg} x={7.9} y={-2.3} w={2.2} d={1.8} h={0.25} z={1} />
          <Box cfg={cfg} x={8.6} y={-1.8} w={0.8} d={0.8} h={0.4} z={1.25} tone="accent" />
        </g>

        {/* 05 Fulfilment — dispatched crate on its way back */}
        <g {...groupProps(4)}>
          <Box cfg={cfg} x={2} y={0.7} w={4} d={2.6} h={0.4} tone="stone" />
          <Box cfg={cfg} x={3.4} y={1.4} w={1.2} d={1.2} h={1.2} z={0.4} tone="accent" />
        </g>

        <StageTag at={[2, 11.2, 3.4]} index={0} active={active === 0} dx={-30} dy={-48} onSelect={select} />
        <StageTag at={[11, 11, 3.4]} index={1} active={active === 1} dx={0} dy={-52} onSelect={select} />
        <StageTag at={[18, 4, 1.5]} index={2} active={active === 2} dx={14} dy={104} onSelect={select} />
        <StageTag at={[9, -1.4, 1.65]} index={3} active={active === 3} dx={44} dy={-50} onSelect={select} />
        <StageTag at={[4, 2, 1.6]} index={4} active={active === 4} dx={-6} dy={-44} onSelect={select} />
        <StageTag at={[3.25, 13.65, 1.6]} index={5} active={active === 5} dx={-44} dy={96} onSelect={select} />
        <text x="645" y="418" textAnchor="end" className="hn-caption">industrial network · 150 km</text>
      </svg>

      <div className="hn-card" aria-live={playing ? 'off' : 'polite'}>
        <div className="hn-card__ref">DWG 01 · REQ-7EDE89 · 6205-2RS1 · ILLUSTRATIVE</div>
        <div className="hn-card__title">{stage.title}</div>
        <div className="hn-card__log" key={active}>
          <span aria-hidden>›</span> {stage.log}
        </div>
      </div>

      <div className="hn-controls">
        <ol className="hn-track" aria-label="Stages">
          {STAGES.map((s, i) => (
            <li key={s.n}>
              <button
                type="button"
                className={`hn-track__seg${i < active ? ' is-done' : ''}${i === active ? ' is-active' : ''}`}
                aria-current={i === active ? 'step' : undefined}
                onClick={() => select(i)}
              >
                <span className="hn-track__bar">
                  {i === active && (
                    <span
                      className="hn-track__fill"
                      ref={(el) => {
                        fill.current = el;
                        paint();
                      }}
                    />
                  )}
                </span>
                <span className="hn-track__label">{s.track}</span>
              </button>
            </li>
          ))}
        </ol>
        <button type="button" className="btn btn--sm hn-toggle" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause walkthrough' : 'Play walkthrough'}>
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          {playing ? 'Pause' : 'Play'}
        </button>
      </div>
    </div>
  );
}
