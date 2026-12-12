import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { Box, FloorPath, FloorRect, project, type IsoCfg } from './iso';

/**
 * Interactive hero: one emergency request moving through PARTLINK.
 * 01 Factory (line down) → 02 Discovery (matching) → 03 Supplier (quote) → 04 Fulfilment.
 * Stages auto-advance; labels, drawings and the progress track are all clickable.
 */

const STAGE_MS = 4200;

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
  { n: '03', label: 'Supplier · in stock', track: 'Quotation', title: 'Quotation accepted', log: 'Stock confirmed today · 6.2 km away · procurement created' },
  { n: '04', label: 'Fulfilment', track: 'Fulfilment', title: 'In fulfilment', log: 'Ready for pickup · stock reserved · every step on record' },
];

const cfg: IsoCfg = { scale: 15, ox: 300, oy: 70 };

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
  const w = 30 + s.label.length * 6.6;
  const tx = px + dx - w / 2;
  const ty = py + dy - 13;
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
      <line x1={px} y1={py} x2={px + dx} y2={py + dy + 13} className="hn-tag__leader" />
      <circle cx={px} cy={py} r={1.8} className="hn-tag__dot" />
      <rect x={tx} y={ty} width={w} height={26} rx={4} className="hn-tag__box" />
      <rect x={tx + 5} y={ty + 5} width={20} height={16} rx={2} className="hn-tag__num-bg" />
      <text x={tx + 15} y={ty + 16.5} textAnchor="middle" className="hn-tag__num">{s.n}</text>
      <text x={tx + 31} y={ty + 17} className="hn-tag__label">{s.label}</text>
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
  const st = (i: number) => `hn-stage${active === i ? ' is-active' : ''}`;
  const route = (i: number) => `hn-route${active === i ? ' is-active' : ''}`;
  const groupProps = (i: number) => ({ className: st(i), onClick: () => select(i) });

  return (
    <div className={`hero-network${reduced ? ' is-reduced' : ''}`}>
      <svg viewBox="0 0 600 470" className="hero-illustration" role="group" aria-labelledby="hero-ill-title hero-ill-desc">
        <title id="hero-ill-title">How a spare part moves through PARTLINK</title>
        <desc id="hero-ill-desc">
          Interactive isometric diagram in four stages: a factory with a stopped line raises a request, discovery matches it to nearby stock, a supplier confirms and is accepted, and the part is dispatched back to the factory.
        </desc>

        {/* Network boundary and faint secondary nodes */}
        <FloorRect cfg={cfg} x={-3} y={-3} w={26} d={24} dashed stroke="#c9c9c0" />
        <FloorPath cfg={cfg} points={[[2, 18], [2, 22]]} dashed stroke="#c9c9c0" />
        <FloorPath cfg={cfg} points={[[20, 4], [23, 4]]} dashed stroke="#c9c9c0" />
        <g className="hn-faint">
          <Box cfg={cfg} x={18.5} y={15.5} w={3} d={3} h={0.4} tone="stone" />
          <Box cfg={cfg} x={-1.5} y={15} w={2.5} d={2.5} h={0.4} tone="stone" />
        </g>
        <FloorPath cfg={cfg} points={[[11.5, 13], [11.5, 17], [20, 17]]} stroke="#c9c9c0" width={1} dashed />

        {/* Routes: each one belongs to the stage that uses it */}
        <FloorPath cfg={cfg} className={route(0)} points={[[3, 6], [3, 10], [10, 10]]} stroke="#b5b7b3" width={1.4} />
        <FloorPath cfg={cfg} className={route(1)} points={[[13, 10], [17, 10], [17, 6]]} stroke="#b5b7b3" width={1.4} />
        <FloorPath cfg={cfg} className={route(2)} points={[[17, 3], [17, -1], [10, -1]]} stroke="#b5b7b3" width={1.4} />
        <FloorPath cfg={cfg} className={route(3)} points={[[6, -1], [3, -1], [3, 0]]} stroke="#b5b7b3" width={1.4} />

        {/* 01 Factory */}
        <g {...groupProps(0)}>
          <Box cfg={cfg} x={0} y={0} w={6} d={6} h={0.6} />
          <Box cfg={cfg} x={0.8} y={0.8} w={4.4} d={2.6} h={2.6} />
          <Box cfg={cfg} x={0.8} y={3.6} w={2.2} d={1.6} h={1.4} tone="stone" />
          <Box cfg={cfg} x={3.4} y={3.8} w={1.2} d={1.2} h={0.9} tone="accent" />
        </g>

        {/* 02 Discovery — matching engine */}
        <g {...groupProps(1)}>
          <Box cfg={cfg} x={9} y={8} w={5} d={5} h={0.6} />
          <Box cfg={cfg} x={10} y={9} w={3} d={3} h={0.5} z={0.6} tone="stone" />
          <Box cfg={cfg} x={10.6} y={9.6} w={1.8} d={1.8} h={1.8} z={1.1} tone="ink" />
          <Box cfg={cfg} x={11.05} y={10.05} w={0.9} d={0.9} h={0.5} z={2.9} tone="accent" />
        </g>

        {/* 03 Supplier — stock racks */}
        <g {...groupProps(2)}>
          <Box cfg={cfg} x={15} y={1} w={5} d={5} h={0.6} />
          <Box cfg={cfg} x={15.6} y={1.6} w={3.8} d={0.9} h={2.4} />
          <Box cfg={cfg} x={15.6} y={3.1} w={3.8} d={0.9} h={2.4} />
          <Box cfg={cfg} x={15.6} y={4.6} w={1.2} d={0.9} h={0.9} z={0.6} tone="accent" />
        </g>

        {/* 04 Fulfilment — dispatched crate on its way back */}
        <g {...groupProps(3)}>
          <Box cfg={cfg} x={6} y={-3.6} w={4} d={2.6} h={0.4} tone="stone" />
          <Box cfg={cfg} x={7.4} y={-2.9} w={1.2} d={1.2} h={1.2} z={0.4} tone="accent" />
        </g>

        <StageTag at={[3, 2, 3.2]} index={0} active={active === 0} dx={-40} dy={-40} onSelect={select} />
        <StageTag at={[11.5, 10.5, 3.4]} index={1} active={active === 1} dx={0} dy={-44} onSelect={select} />
        <StageTag at={[17.5, 2, 3]} index={2} active={active === 2} dx={-10} dy={-44} onSelect={select} />
        <StageTag at={[8, -2.3, 1.6]} index={3} active={active === 3} dx={-10} dy={-38} onSelect={select} />
        <text x="585" y="458" textAnchor="end" className="hn-caption">industrial network · 150 km</text>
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
