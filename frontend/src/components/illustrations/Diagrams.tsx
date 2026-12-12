/* Engineering-drawing style diagrams for the marketing site. Pure SVG. */

const mono = { fontFamily: 'IBM Plex Mono, monospace' } as const;

/** Part identification: deep-groove bearing section with dimension lines and a spec callout. */
export function PartDrawing() {
  return (
    <svg viewBox="0 0 520 300" className="diagram" role="img" aria-labelledby="pd-t">
      <title id="pd-t">Technical drawing of a 6205 deep groove ball bearing with bore 25 mm, outer diameter 52 mm and width 15 mm</title>
      <defs>
        <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="#8f9399" strokeWidth="1" />
        </pattern>
      </defs>
      {/* Front view */}
      <g transform="translate(130 150)">
        <circle r="104" fill="#fff" stroke="#14161a" strokeWidth="1.5" />
        <circle r="86" fill="none" stroke="#14161a" strokeWidth="1" />
        <circle r="66" fill="none" stroke="#8f9399" strokeWidth="1" strokeDasharray="3 3" />
        {Array.from({ length: 9 }).map((_, i) => {
          const a = (i / 9) * Math.PI * 2;
          return <circle key={i} cx={Math.cos(a) * 66} cy={Math.sin(a) * 66} r="13" fill="#f1f1ec" stroke="#14161a" strokeWidth="1" />;
        })}
        <circle r="50" fill="#fff" stroke="#14161a" strokeWidth="1" />
        <circle r="50" fill="none" stroke="#1f6f4a" strokeWidth="2" />
        <line x1="-118" y1="0" x2="118" y2="0" stroke="#b5b7b3" strokeDasharray="8 3 2 3" />
        <line x1="0" y1="-118" x2="0" y2="118" stroke="#b5b7b3" strokeDasharray="8 3 2 3" />
        {/* bore dimension */}
        <line x1="-50" y1="0" x2="50" y2="0" stroke="#1f6f4a" strokeWidth="1" markerStart="url(#arr)" markerEnd="url(#arr)" />
        <rect x="-22" y="-20" width="44" height="16" fill="#fff" />
        <text y="-8" textAnchor="middle" fontSize="11" fill="#1f6f4a" style={mono}>⌀25</text>
      </g>
      {/* Section view */}
      <g transform="translate(300 46)">
        <rect x="0" y="0" width="44" height="34" fill="url(#hatch)" stroke="#14161a" />
        <rect x="0" y="174" width="44" height="34" fill="url(#hatch)" stroke="#14161a" />
        <rect x="0" y="34" width="44" height="22" fill="#fff" stroke="#14161a" />
        <rect x="0" y="152" width="44" height="22" fill="#fff" stroke="#14161a" />
        <circle cx="22" cy="45" r="9" fill="#f1f1ec" stroke="#14161a" />
        <circle cx="22" cy="163" r="9" fill="#f1f1ec" stroke="#14161a" />
        <line x1="-10" y1="104" x2="54" y2="104" stroke="#b5b7b3" strokeDasharray="8 3 2 3" />
        {/* OD */}
        <line x1="66" y1="0" x2="66" y2="208" stroke="#14161a" strokeWidth="0.8" markerStart="url(#arr)" markerEnd="url(#arr)" />
        <line x1="44" y1="0" x2="72" y2="0" stroke="#b5b7b3" />
        <line x1="44" y1="208" x2="72" y2="208" stroke="#b5b7b3" />
        <text x="74" y="108" fontSize="11" fill="#14161a" style={mono}>⌀52</text>
        {/* width */}
        <line x1="0" y1="228" x2="44" y2="228" stroke="#14161a" strokeWidth="0.8" markerStart="url(#arr)" markerEnd="url(#arr)" />
        <text x="22" y="246" textAnchor="middle" fontSize="11" fill="#14161a" style={mono}>15</text>
      </g>
      {/* Callout */}
      <g transform="translate(400 70)">
        <rect width="112" height="96" rx="4" fill="#fff" stroke="#cfcfc6" />
        <text x="10" y="20" fontSize="10" fill="#646870" style={mono}>PART</text>
        <text x="10" y="36" fontSize="12" fill="#14161a" fontWeight="600" style={mono}>6205-2RS1</text>
        <line x1="10" x2="102" y1="46" y2="46" stroke="#e3e3dc" />
        <text x="10" y="62" fontSize="10" fill="#646870" style={mono}>bore   25 mm</text>
        <text x="10" y="76" fontSize="10" fill="#646870" style={mono}>OD     52 mm</text>
        <text x="10" y="90" fontSize="10" fill="#646870" style={mono}>seal   2RS</text>
      </g>
      <defs>
        <marker id="arr" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 2 L10 5 L0 8 Z" fill="currentColor" />
        </marker>
      </defs>
    </svg>
  );
}

/** Factory-to-factory network: concentric distance rings around a factory, nodes by type. */
export function NetworkRings() {
  const nodes: { x: number; y: number; kind: 'factory' | 'supplier' | 'repair'; on?: boolean }[] = [
    { x: 330, y: 92, kind: 'supplier', on: true },
    { x: 196, y: 70, kind: 'factory', on: true },
    { x: 384, y: 206, kind: 'repair' },
    { x: 150, y: 214, kind: 'supplier' },
    { x: 446, y: 120, kind: 'factory' },
    { x: 98, y: 120, kind: 'repair' },
    { x: 296, y: 262, kind: 'supplier', on: true },
    { x: 480, y: 250, kind: 'supplier' },
  ];
  const c = { x: 270, y: 160 };
  return (
    <svg viewBox="0 0 540 320" className="diagram" role="img" aria-labelledby="nr-t">
      <title id="nr-t">Network diagram: a factory at the centre with nearby suppliers, factories and repair shops placed on 25, 50 and 100 kilometre rings</title>
      {[60, 110, 160].map((r, i) => (
        <g key={r}>
          <circle cx={c.x} cy={c.y} r={r} fill="none" stroke="#cfcfc6" strokeDasharray={i === 2 ? '4 4' : undefined} />
          <text x={c.x + r * 0.71 + 4} y={c.y - r * 0.71} fontSize="10" fill="#8f9399" style={mono}>{[25, 50, 100][i]} km</text>
        </g>
      ))}
      {nodes.filter((n) => n.on).map((n, i) => (
        <line key={i} x1={c.x} y1={c.y} x2={n.x} y2={n.y} stroke="#1f6f4a" strokeWidth="1.2" />
      ))}
      {nodes.map((n, i) =>
        n.kind === 'factory' ? (
          <rect key={i} x={n.x - 7} y={n.y - 7} width="14" height="14" fill={n.on ? '#14161a' : '#fff'} stroke="#14161a" />
        ) : n.kind === 'supplier' ? (
          <rect key={i} x={n.x - 7} y={n.y - 7} width="14" height="14" transform={`rotate(45 ${n.x} ${n.y})`} fill={n.on ? '#1f6f4a' : '#fff'} stroke={n.on ? '#1f6f4a' : '#646870'} />
        ) : (
          <circle key={i} cx={n.x} cy={n.y} r="7" fill="#fff" stroke="#646870" />
        ),
      )}
      <circle cx={c.x} cy={c.y} r="11" fill="#14161a" />
      <circle cx={c.x} cy={c.y} r="4" fill="#4cc38a" />
      <g transform="translate(16 286)" fontSize="11" fill="#646870">
        <rect x="0" y="-9" width="10" height="10" fill="#14161a" /><text x="16" y="0">Factory</text>
        <rect x="86" y="-9" width="10" height="10" fill="#1f6f4a" transform="rotate(45 91 -4)" /><text x="104" y="0">Supplier</text>
        <circle cx="187" cy="-4" r="5" fill="#fff" stroke="#646870" /><text x="198" y="0">Repair shop</text>
      </g>
    </svg>
  );
}

/** Procurement lifecycle track. */
export function LifecycleTrack() {
  const steps = ['Open', 'Matching', 'Quotations', 'Accepted', 'Fulfilment', 'Completed'];
  return (
    <svg viewBox="0 0 640 110" className="diagram" role="img" aria-labelledby="lt-t">
      <title id="lt-t">Request lifecycle: Open, Matching, Quotations, Accepted, Fulfilment, Completed</title>
      <line x1="40" y1="40" x2="600" y2="40" stroke="#cfcfc6" strokeWidth="2" />
      <line x1="40" y1="40" x2="376" y2="40" stroke="#1f6f4a" strokeWidth="2" />
      {steps.map((s, i) => {
        const x = 40 + i * 112;
        const done = i < 3;
        const cur = i === 3;
        return (
          <g key={s}>
            <circle cx={x} cy={40} r={cur ? 9 : 7} fill={done ? '#1f6f4a' : '#fff'} stroke={done || cur ? '#1f6f4a' : '#cfcfc6'} strokeWidth="2" />
            {cur && <circle cx={x} cy={40} r="3" fill="#1f6f4a" />}
            <text x={x} y={74} textAnchor="middle" fontSize="12" fontWeight={cur ? 600 : 500} fill={i > 3 ? '#8f9399' : '#14161a'}>{s}</text>
            <text x={x} y={92} textAnchor="middle" fontSize="10" fill="#8f9399" style={mono}>{String(i + 1).padStart(2, '0')}</text>
          </g>
        );
      })}
    </svg>
  );
}
