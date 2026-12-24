import { cn } from "@/lib/utils";

/**
 * Every Pesewa brand mark: a coin made of dots, with one gold dot that has
 * dropped out of the bottom. One pesewa = one dot; every one counts, and a
 * dropped dot is a price drop.
 *
 * Grid: 11 x 11 cells, 12 units apart. Cells within radius 5.1 of the centre
 * form the coin; the two cells below the centre are left empty (the notch the
 * gold dot fell out of).
 */
const CELL = 12;
const OFFSET = 6;

export type CoinDot = { x: number; y: number; d: number };

export const COIN_DOTS: CoinDot[] = (() => {
  const dots: CoinDot[] = [];
  for (let row = 0; row < 11; row++) {
    for (let col = 0; col < 11; col++) {
      const dist = Math.hypot(col - 5, row - 5);
      if (dist > 5.1) continue;
      if (col === 5 && (row === 9 || row === 10)) continue;
      dots.push({ x: OFFSET + CELL * col, y: OFFSET + CELL * row, d: Math.round(dist * 90) });
    }
  }
  return dots;
})();

export const DROP_REST_Y = 150;
export const DROP_NOTCH_Y = 126;

type MarkProps = {
  /** Height in px. Width follows the 132:160 aspect ratio. */
  size?: number;
  className?: string;
  title?: string;
  /** Hide from assistive tech when the wordmark next to it already says the name. */
  decorative?: boolean;
};

/** Static mark. Dots use currentColor; the dropped dot is always gold. */
export function LogoMark({ size = 40, className, title = "Every Pesewa", decorative = false }: MarkProps) {
  const h = size;
  const w = (size * 132) / 160;
  return (
    <svg
      viewBox="0 0 132 160"
      width={w}
      height={h}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : title}
      aria-hidden={decorative ? true : undefined}
      className={cn("text-coin", className)}
    >
      {COIN_DOTS.map((p) => (
        <circle key={`${p.x}-${p.y}`} cx={p.x} cy={p.y} r={4.7} fill="currentColor" />
      ))}
      <circle cx={66} cy={DROP_REST_Y} r={5.6} className="fill-gold" />
    </svg>
  );
}

type LogoProps = {
  size?: number;
  /** Use on dark backgrounds: dots and wordmark switch to the light ink. */
  onDark?: boolean;
  className?: string;
};

/** Horizontal lockup: mark + lowercase wordmark. */
export function Logo({ size = 36, onDark = false, className }: LogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark
        size={size}
        decorative
        className={onDark ? "text-primary-foreground" : "text-coin"}
      />
      <span
        className={cn(
          "display text-[1.35rem] leading-none tracking-[-0.045em] font-bold",
          onDark ? "text-primary-foreground" : "text-foreground",
        )}
      >
        every pesewa
      </span>
    </span>
  );
}
