import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { COIN_DOTS, DROP_REST_Y } from "./logo";

type PesewaLoaderProps = {
  /** Visible caption under (or beside, if `inline`) the animation. Also the accessible label. */
  label?: string;
  /** Mark height in px. */
  size?: number;
  /** Lay the mark and label out in a row, e.g. inside a card. */
  inline?: boolean;
  /**
   * "full": radiating dot wave plus the gold dot dropping out of the coin (the signature loader).
   * "pulse": the whole coin gently pulses. Cheap enough for dozens at once, e.g. image placeholders.
   */
  variant?: "full" | "pulse";
  className?: string;
};

/**
 * The animated Every Pesewa logo used as a loading indicator.
 * Respects prefers-reduced-motion (see styles.css): the animation stops and a still logo remains.
 */
export function PesewaLoader({
  label = "Loading",
  size = 72,
  inline = false,
  variant = "full",
  className,
}: PesewaLoaderProps) {
  const full = variant === "full";
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex items-center justify-center gap-3 text-coin",
        inline ? "flex-row" : "flex-col",
        className,
      )}
    >
      <svg
        viewBox="0 0 132 160"
        width={(size * 132) / 160}
        height={size}
        aria-hidden="true"
        className={cn("shrink-0 overflow-visible", !full && "pw-pulse")}
      >
        {COIN_DOTS.map((p) => (
          <circle
            key={`${p.x}-${p.y}`}
            cx={p.x}
            cy={p.y}
            r={4.7}
            fill="currentColor"
            className={full ? "pw-dot" : undefined}
            style={full ? ({ "--d": p.d } as CSSProperties) : undefined}
          />
        ))}
        <circle
          cx={66}
          cy={DROP_REST_Y}
          r={5.6}
          className={cn("fill-gold", full && "pw-drop")}
        />
      </svg>
      {label ? (
        <span className="text-sm font-semibold tracking-tight text-muted-foreground">{label}</span>
      ) : (
        <span className="sr-only">Loading</span>
      )}
    </div>
  );
}

/** Centred block loader for page-level and section-level waits. */
export function PesewaLoaderBlock({
  label = "Loading",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex min-h-[40vh] items-center justify-center py-16", className)}>
      <PesewaLoader label={label} size={96} />
    </div>
  );
}
