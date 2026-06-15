import { Link } from "@tanstack/react-router";
import { TrendingDown } from "lucide-react";
import { formatGHS, formatPercent } from "@/lib/format";

export type ProductCardData = {
  slug: string;
  name: string;
  brand: string;
  image_url: string | null;
  best_price: number | null;
  avg_30d?: number | null;
  discount_pct?: number | null;
  vendor_count?: number;
  /** Compact label describing which variant the price refers to (e.g. "256GB · New"). */
  variant_label?: string;
  /** When set, the user hasn't pinned these axes and multiple values exist in the result. */
  ambiguous_axes?: Array<{ slug: string; values: string[] }>;
};

export function ProductCard({ p }: { p: ProductCardData }) {
  const showDiscount = p.discount_pct && p.discount_pct > 0.02;
  return (
    <Link
      to="/product/$slug"
      params={{ slug: p.slug }}
      className="group flex flex-col overflow-hidden rounded-xl border border-border bg-surface transition-all hover:border-primary/40 hover:shadow-[var(--shadow-glow)]"
    >
      <div className="aspect-square overflow-hidden bg-surface-elevated">
        {p.image_url ? (
          <img
            src={p.image_url}
            alt={p.name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">
            No image
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">{p.brand}</div>
        <div className="line-clamp-2 text-sm font-medium leading-snug">{p.name}</div>
        {p.variant_label ? (
          <div className="text-[11px] text-muted-foreground">{p.variant_label}</div>
        ) : null}
        {p.ambiguous_axes && p.ambiguous_axes.length > 0 ? (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {p.ambiguous_axes.slice(0, 1).flatMap((a) =>
              a.values.slice(0, 3).map((v) => (
                <span
                  key={`${a.slug}-${v}`}
                  className="rounded-full border border-border bg-surface-elevated px-1.5 py-0.5 text-[10px] capitalize text-muted-foreground"
                >
                  {v}
                </span>
              ))
            )}
            <span className="text-[10px] text-muted-foreground">choose →</span>
          </div>
        ) : null}
        <div className="mt-auto flex items-end justify-between pt-2">
          <div>
            <div className="tabular-nums text-base font-semibold">
              {p.best_price !== null
                ? p.ambiguous_axes && p.ambiguous_axes.length > 0
                  ? `from ${formatGHS(p.best_price)}`
                  : formatGHS(p.best_price)
                : "—"}
            </div>
            {showDiscount && p.avg_30d ? (
              <div className="tabular-nums text-xs text-muted-foreground line-through">
                {formatGHS(p.avg_30d)}
              </div>
            ) : p.vendor_count !== undefined ? (
              <div className="text-xs text-muted-foreground">
                {p.vendor_count} {p.vendor_count === 1 ? "vendor" : "vendors"}
              </div>
            ) : null}
          </div>
          {showDiscount ? (
            <span className="tabular-nums inline-flex items-center gap-1 rounded-md bg-primary/15 px-2 py-1 text-xs font-semibold text-primary">
              <TrendingDown className="h-3 w-3" />−{formatPercent(p.discount_pct!)}
            </span>
          ) : null}
        </div>
      </div>
    </Link>
  );
}
