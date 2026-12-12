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
      <line x1={px} y1={py} x2={px + dx} y2={py + dy + 15} className="hn-tag__leader" />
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
  const st = (i: number) => `hn-stage${active === i ? ' is-active' : ''}`;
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
        <FloorRect cfg={cfg} x={-2.5} y={-3} w={22} d={21} dashed stroke="#cfcfc6" />
        <g className="hn-faint">
          <Box cfg={cfg} x={16.5} y={11} w={2.6} d={2.6} h={0.4} tone="stone" />
          <Box cfg={cfg} x={3} y={17} w={2.4} d={2.4} h={0.4} tone="stone" />
        </g>
        <FloorPath cfg={cfg} points={[[13.5, 12.5], [16.5, 12.5]]} stroke="#cfcfc6" dashed />
        <FloorPath cfg={cfg} points={[[5, 15.5], [5, 17]]} stroke="#cfcfc6" dashed />

        {/* Routes: each one belongs to the stage that uses it */}
        <FloorPath cfg={cfg} className={route(0)} points={[[5, 12], [8.5, 12]]} stroke="#b5b7b3" width={1.6} />
        <FloorPath cfg={cfg} className={route(1)} points={[[11, 8.5], [11, 3], [13.5, 3]]} stroke="#b5b7b3" width={1.6} />
        <FloorPath cfg={cfg} className={route(2)} points={[[16, 0.5], [16, -1.5], [4, -1.5], [4, 0.7]]} stroke="#b5b7b3" width={1.6} />
        <FloorPath cfg={cfg} className={route(3)} points={[[2, 2], [1, 2], [1, 9]]} stroke="#b5b7b3" width={1.6} />

        {/* 01 Factory */}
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

        {/* 04 Fulfilment — dispatched crate on its way back */}
        <g {...groupProps(3)}>
          <Box cfg={cfg} x={2} y={0.7} w={4} d={2.6} h={0.4} tone="stone" />
          <Box cfg={cfg} x={3.4} y={1.4} w={1.2} d={1.2} h={1.2} z={0.4} tone="accent" />
        </g>

        <StageTag at={[2, 11.2, 3.4]} index={0} active={active === 0} dx={-30} dy={-48} onSelect={select} />
        <StageTag at={[11, 11, 3.4]} index={1} active={active === 1} dx={0} dy={-52} onSelect={select} />
        <StageTag at={[16, 1.5, 3]} index={2} active={active === 2} dx={30} dy={-48} onSelect={select} />
        <StageTag at={[4, 2, 1.6]} index={3} active={active === 3} dx={0} dy={-44} onSelect={select} />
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
