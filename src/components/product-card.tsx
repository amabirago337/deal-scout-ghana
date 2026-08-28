import { Link } from "@tanstack/react-router";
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
      className="tile-lift group flex flex-col overflow-hidden rounded-2xl border border-border bg-card"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-card p-5">
        {p.image_url ? (
          <img
            src={p.image_url}
            alt={p.name}
            loading="lazy"
            className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center rounded-xl bg-secondary text-xs text-muted-foreground">
            No image
          </div>
        )}
        {showDiscount ? (
          <span className="tabular absolute left-4 top-4 rounded-full bg-mint px-2.5 py-1 text-[11px] font-extrabold text-foreground">
            −{formatPercent(p.discount_pct!)}
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 px-5 pb-5">
        <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
          {p.brand}
        </div>
        <div className="line-clamp-2 text-[15px] font-bold leading-snug tracking-tight">
          {p.name}
        </div>
        {p.variant_label ? (
          <div className="text-xs font-medium text-muted-foreground">{p.variant_label}</div>
        ) : null}
        {p.ambiguous_axes && p.ambiguous_axes.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {p.ambiguous_axes.slice(0, 1).flatMap((a) =>
              a.values.slice(0, 3).map((v) => (
                <span
                  key={`${a.slug}-${v}`}
                  className="rounded-full bg-secondary px-2.5 py-0.5 text-[10px] font-semibold capitalize text-foreground"
                >
                  {v}
                </span>
              ))
            )}
          </div>
        ) : null}
        <div className="mt-auto pt-4">
          <div className="flex items-baseline gap-2">
            <div className="tabular display text-xl font-extrabold">
              {p.best_price !== null
                ? p.ambiguous_axes && p.ambiguous_axes.length > 0
                  ? `from ${formatGHS(p.best_price)}`
                  : formatGHS(p.best_price)
                : <span className="text-sm font-semibold text-muted-foreground">No price yet</span>}
            </div>
            {showDiscount && p.avg_30d ? (
              <div className="tabular text-xs text-muted-foreground line-through">
                {formatGHS(p.avg_30d)}
              </div>
            ) : null}
          </div>
          {p.vendor_count !== undefined ? (
            <div className="mt-0.5 text-xs font-medium text-muted-foreground">
              {p.best_price === null
                ? "Awaiting vendor offers"
                : `${p.vendor_count} ${p.vendor_count === 1 ? "vendor" : "vendors"}`}
            </div>
          ) : null}
        </div>

        </div>
      </div>
    </Link>
  );
}
