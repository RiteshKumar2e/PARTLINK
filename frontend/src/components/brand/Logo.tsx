/**
 * The one and only way to render the PARTLINK identity. Always uses the SVG assets in
 * /public/brand so the mark is never redrawn differently on individual pages.
 */
interface Props {
  variant?: 'full' | 'symbol';
  tone?: 'default' | 'mono' | 'white';
  height?: number;
  className?: string;
}

const SRC = {
  full: { default: '/brand/partlink-logo.svg', mono: '/brand/partlink-logo-mono.svg', white: '/brand/partlink-logo-white.svg' },
  symbol: { default: '/brand/partlink-symbol.svg', mono: '/brand/partlink-symbol-mono.svg', white: '/brand/partlink-symbol-white.svg' },
} as const;

const RATIO = { full: 129.6 / 24, symbol: 1 } as const;

export function Logo({ variant = 'full', tone = 'default', height = 22, className }: Props) {
  return (
    <img
      src={SRC[variant][tone]}
      alt="PARTLINK"
      height={height}
      width={Math.round(height * RATIO[variant])}
      className={className}
      style={{ height, width: 'auto' }}
      draggable={false}
    />
  );
}
