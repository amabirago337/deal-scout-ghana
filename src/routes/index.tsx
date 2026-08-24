import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { formatGHS, formatPercent } from "@/lib/format";
import { Search, TrendingDown, Tag as TagIcon, ArrowRight, Bell, Layers } from "lucide-react";
import { cached, CACHE_KEYS } from "@/lib/edge-cache.server";
import { AlertModal } from "@/components/alert-modal";

const HOME_CACHE_TTL = 60; // seconds

const loadHomeData = async () => {
  const [trending, stats, productRows, categoryRows] = await Promise.all([
    supabase
      .from("deal_scores")
      .select("product_id, current_best_price, avg_30d, discount_pct, label, products!inner(slug, name, brand, category, image_url)")
      .order("discount_pct", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(8),
    Promise.all([
      supabase.from("products").select("*", { count: "exact", head: true }),
      supabase.from("vendors").select("*", { count: "exact", head: true }),
      supabase.from("deal_scores").select("discount_pct").gt("discount_pct", 0),
    ]),
    supabase.from("products").select("category, categories"),
    supabase.from("categories").select("id, slug, name, parent_id, sort_order").order("sort_order").order("name"),
  ]);

  const [pCount, vCount, scores] = stats;
  const avgSavings = scores.data && scores.data.length > 0
    ? scores.data.reduce((s, r) => s + Number(r.discount_pct), 0) / scores.data.length
    : 0;

  // Count products per slug (primary or in array)
  const counts: Record<string, number> = {};
  (productRows.data ?? []).forEach((p) => {
    const slugs = new Set<string>();
    if (p.category) slugs.add(p.category);
    (p.categories ?? []).forEach((s: string) => slugs.add(s));
    slugs.forEach((s) => { counts[s] = (counts[s] || 0) + 1; });
  });

  // Top-level categories (parent_id null). Count recursively includes all descendants.
  const allCats = (categoryRows.data ?? []).map((c) => ({
    id: c.id, slug: c.slug, name: c.name, parent_id: c.parent_id as string | null, sort_order: c.sort_order ?? 0,
  }));
  const sumDescendants = (id: string, slug: string): number => {
    let n = counts[slug] ?? 0;
    for (const child of allCats.filter((c) => c.parent_id === id)) {
      n += sumDescendants(child.id, child.slug);
    }
    return n;
  };
  const topCats = allCats
    .filter((c) => !c.parent_id)
    .map((p) => ({ slug: p.slug, name: p.name, productCount: sumDescendants(p.id, p.slug) }));

  return {
    trending: trending.data ?? [],
    stats: {
      products: pCount.count ?? 0,
      vendors: vCount.count ?? 0,
      avgSavings,
    },
    topCategories: topCats,
    totalCategoryCount: allCats.filter((c) => !c.parent_id).length,
  };
};

const getHomeData = createServerFn({ method: "GET" }).handler(async () => {
  const data = await cached(CACHE_KEYS.homeData, HOME_CACHE_TTL, loadHomeData);
  // Hint browsers/CDN to also cache briefly
  setResponseHeader("Cache-Control", `public, max-age=30, s-maxage=${HOME_CACHE_TTL}, stale-while-revalidate=120`);
  return data;
});

export const Route = createFileRoute("/")({
  loader: () => getHomeData(),
  component: HomePage,
  head: () => ({
    meta: [
      { title: "PriceWise Ghana — Compare prices, find the best deals" },
      { name: "description", content: "Compare phones, TVs, laptops, and appliances across Ghana's top vendors. Track prices and save more." },
    ],
  }),
});

const MAX_HOME_CATEGORIES = 10;

function HomePage() {
  const { trending, stats, topCategories, totalCategoryCount } = Route.useLoaderData();
  const [alertFor, setAlertFor] = useState<{ id: string; name: string; price: number } | null>(null);

  const shownCategories = topCategories.slice(0, MAX_HOME_CATEGORIES);
  const hasMore = totalCategoryCount > shownCategories.length || topCategories.length === 0;

  return (
    <div>
      {/* HERO */}
      <section className="relative overflow-hidden border-b border-border">
        <div className="hero-glow absolute inset-0 -z-10" />
        <div className="mx-auto max-w-4xl px-4 pb-14 pt-14 text-center sm:pt-20">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-muted-foreground">
            <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-success" />
            Tracking {stats.products} products across {stats.vendors} vendors
          </div>
          <h1 className="text-balance text-4xl font-bold tracking-tight sm:text-5xl md:text-6xl">
            Compare prices.<br className="hidden sm:block" />{" "}
            <span className="text-primary">Never overpay</span> again.
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-balance text-base text-muted-foreground sm:text-lg">
            Search thousands of products from Ghana&apos;s leading vendors and buy at the best price.
          </p>

          <form action="/search" method="get" className="relative mx-auto mt-8 max-w-2xl">
            <Search className="pointer-events-none absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
            <input
              name="q"
              type="search"
              placeholder="Try iPhone 13, Hisense 50&quot; TV, MacBook Air…"
              className="card-shadow h-16 w-full rounded-full border border-border bg-background pl-14 pr-32 text-base outline-none transition-shadow placeholder:text-muted-foreground focus:border-primary focus:ring-4 focus:ring-primary/10"
              autoFocus
            />
            <button
              type="submit"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              Search
            </button>
          </form>

          {/* Stat strip */}
          <div className="mx-auto mt-10 grid max-w-2xl grid-cols-3 gap-3">
            {[
              { v: String(stats.products), l: "Products tracked", accent: false },
              { v: String(stats.vendors), l: "Vendors monitored", accent: false },
              { v: formatPercent(stats.avgSavings), l: "Avg. savings", accent: true },
            ].map((s) => (
              <div key={s.l} className="rounded-2xl border border-border bg-background px-4 py-4">
                <div className={`tabular text-2xl font-bold ${s.accent ? "text-success" : ""}`}>{s.v}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">{s.l}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CATEGORIES */}
      <section className="mx-auto max-w-7xl px-4 pt-12 sm:px-6">
        <div className="mb-5 flex items-end justify-between">
          <h2 className="text-2xl font-bold tracking-tight">Browse categories</h2>
          {hasMore && (
            <Link to="/categories" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
              See all categories <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
        {shownCategories.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-surface p-8 text-center text-sm text-muted-foreground">
            No categories yet — admins can add them in the dashboard.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
            {shownCategories.map((c: { slug: string; name: string; productCount: number }) => (
              <Link
                key={c.slug}
                to="/category/$slug"
                params={{ slug: c.slug }}
                className="group flex flex-col items-center gap-3 rounded-2xl border border-border bg-card p-5 text-center transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-[var(--shadow-card)]"
              >
                <span className="grid h-12 w-12 place-items-center rounded-full bg-accent text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                  <TagIcon className="h-5 w-5" />
                </span>
                <span className="text-sm font-semibold capitalize leading-snug">{c.name}</span>
                <span className="tabular -mt-2 text-xs text-muted-foreground">
                  {c.productCount} {c.productCount === 1 ? "product" : "products"}
                </span>
              </Link>
            ))}
            {hasMore && (
              <Link
                to="/categories"
                className="group flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-surface p-5 text-center transition-all hover:-translate-y-0.5 hover:border-primary/50"
              >
                <span className="grid h-12 w-12 place-items-center rounded-full bg-background text-primary">
                  <Layers className="h-5 w-5" />
                </span>
                <span className="text-sm font-semibold">See more</span>
                <span className="-mt-2 inline-flex items-center gap-1 text-xs text-muted-foreground group-hover:text-primary">
                  All categories <ArrowRight className="h-3 w-3" />
                </span>
              </Link>
            )}
          </div>
        )}
      </section>

      {/* TRENDING DEALS */}
      <section className="mx-auto mt-14 max-w-7xl px-4 sm:px-6">
        <div className="mb-5 flex items-end justify-between">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-success">
              <TrendingDown className="h-4 w-4" />
              Price drops
            </div>
            <h2 className="mt-1 text-2xl font-bold tracking-tight">Biggest price drops today</h2>
          </div>
          <Link to="/deals" className="hidden items-center gap-1 text-sm font-semibold text-primary hover:underline sm:inline-flex">
            See all deals <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {trending.map((d: typeof trending[number]) => {
            const product = d.products as unknown as { slug: string; name: string; brand: string; image_url: string | null };
            return (
              <div key={d.product_id} className="group relative">
                <Link
                  to="/product/$slug"
                  params={{ slug: product.slug }}
                  className="card-shadow flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card transition-all hover:-translate-y-0.5 hover:border-primary/50"
                >
                  <div className="relative aspect-square overflow-hidden bg-surface p-4">
                    {product.image_url && (
                      <img
                        src={product.image_url}
                        alt={product.name}
                        loading="lazy"
                        className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-105"
                      />
                    )}
                    {Number(d.discount_pct) > 0 && (
                      <span className="tabular absolute left-3 top-3 rounded-full bg-success px-2 py-0.5 text-[11px] font-bold text-success-foreground">
                        −{formatPercent(d.discount_pct)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-1 border-t border-border p-4">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{product.brand}</div>
                    <div className="line-clamp-2 text-sm font-semibold leading-snug group-hover:text-primary">{product.name}</div>
                    <div className="mt-auto flex items-baseline gap-2 pt-3">
                      <div className="tabular text-lg font-bold tracking-tight">{formatGHS(d.current_best_price)}</div>
                      {Number(d.discount_pct) > 0 && (
                        <div className="tabular text-xs text-muted-foreground line-through">
                          {formatGHS(d.avg_30d)}
                        </div>
                      )}
                    </div>
                  </div>
                </Link>
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setAlertFor({
                      id: d.product_id,
                      name: product.name,
                      price: Number(d.current_best_price),
                    });
                  }}
                  className="card-shadow absolute right-3 top-3 rounded-full border border-border bg-background p-2 text-muted-foreground transition-all hover:bg-primary hover:text-primary-foreground focus:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                  aria-label={`Set price alert for ${product.name}`}
                  title="Set price drop alert"
                >
                  <Bell className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>

        <div className="mt-6 text-center sm:hidden">
          <Link to="/deals" className="inline-flex items-center gap-1 text-sm font-semibold text-primary">
            See all deals <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>


      <div className="h-16" />

      {alertFor && (
        <AlertModal
          open={!!alertFor}
          onClose={() => setAlertFor(null)}
          productId={alertFor.id}
          productName={alertFor.name}
          currentPrice={alertFor.price}
        />
      )}
    </div>
  );
}
