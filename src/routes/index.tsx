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
      <section className="relative overflow-hidden">
        <div className="hero-glow absolute inset-0 -z-10" />
        <div className="mx-auto max-w-4xl px-4 pb-16 pt-16 text-center sm:pt-24">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-surface/60 px-3 py-1 text-xs text-muted-foreground">
            <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />
            Tracking {stats.products} products across {stats.vendors} vendors
          </div>
          <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl md:text-6xl">
            Find the <span className="text-primary">best price</span> on anything in Ghana.
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-balance text-base text-muted-foreground sm:text-lg">
            Compare phones, TVs, laptops and appliances across Jumia, Compughana, Telefonika, Franko Trading and more — in seconds.
          </p>

          <form action="/search" method="get" className="relative mx-auto mt-8 max-w-xl">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
            <input
              name="q"
              type="search"
              placeholder="Try iPhone 13, Hisense 50&quot; TV, MacBook Air…"
              className="h-14 w-full rounded-xl border border-border bg-surface-elevated pl-12 pr-32 text-base placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/50"
              autoFocus
            />
            <button
              type="submit"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              Search
            </button>
          </form>

          {/* Stat strip */}
          <div className="mx-auto mt-10 grid max-w-2xl grid-cols-3 divide-x divide-border rounded-xl border border-border bg-surface/40">
            <div className="px-4 py-4">
              <div className="tabular text-2xl font-semibold">{stats.products}</div>
              <div className="text-xs text-muted-foreground">Products tracked</div>
            </div>
            <div className="px-4 py-4">
              <div className="tabular text-2xl font-semibold">{stats.vendors}</div>
              <div className="text-xs text-muted-foreground">Vendors monitored</div>
            </div>
            <div className="px-4 py-4">
              <div className="tabular text-2xl font-semibold text-primary">{formatPercent(stats.avgSavings)}</div>
              <div className="text-xs text-muted-foreground">Avg. savings</div>
            </div>
          </div>
        </div>
      </section>

      {/* CATEGORIES */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="mb-4 flex items-end justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Browse categories
          </h2>
          {hasMore && (
            <Link to="/categories" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
              See more categories <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
        {shownCategories.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-surface/30 p-8 text-center text-sm text-muted-foreground">
            No categories yet — admins can add them in the dashboard.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
            {shownCategories.map((c: { slug: string; name: string; productCount: number }) => (
              <Link
                key={c.slug}
                to="/category/$slug"
                params={{ slug: c.slug }}
                className="group rounded-xl border border-border bg-surface p-4 transition-all hover:border-primary/40 hover:bg-surface-elevated"
              >
                <TagIcon className="mb-3 h-5 w-5 text-primary" />
                <div className="font-medium capitalize">{c.name}</div>
                <div className="tabular mt-1 text-xs text-muted-foreground">
                  {c.productCount} {c.productCount === 1 ? "product" : "products"}
                </div>
              </Link>
            ))}
            {hasMore && (
              <Link
                to="/categories"
                className="group flex flex-col items-start justify-between rounded-xl border border-dashed border-border bg-surface/40 p-4 transition-all hover:border-primary/40 hover:bg-surface-elevated"
              >
                <Layers className="mb-3 h-5 w-5 text-primary" />
                <div className="font-medium">See more</div>
                <div className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground group-hover:text-foreground">
                  All categories <ArrowRight className="h-3 w-3" />
                </div>
              </Link>
            )}
          </div>
        )}
      </section>


      {/* TRENDING DEALS */}
      <section className="mx-auto mt-12 max-w-7xl px-4 sm:px-6">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-primary">
              <TrendingDown className="h-4 w-4" />
              Trending deals
            </div>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight">Biggest price drops today</h2>
          </div>
          <Link to="/deals" className="hidden items-center gap-1 text-sm text-muted-foreground hover:text-foreground sm:inline-flex">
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
                  className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-surface transition-all hover:border-primary/40 hover:shadow-[var(--shadow-glow)]"
                >
                  <div className="aspect-square overflow-hidden bg-surface-elevated">
                    {product.image_url && (
                      <img
                        src={product.image_url}
                        alt={product.name}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform group-hover:scale-105"
                      />
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-1.5 p-3">
                    <div className="text-xs uppercase tracking-wider text-muted-foreground">{product.brand}</div>
                    <div className="line-clamp-2 text-sm font-medium leading-snug">{product.name}</div>
                    <div className="mt-auto flex items-end justify-between pt-2">
                      <div>
                        <div className="tabular text-base font-semibold">{formatGHS(d.current_best_price)}</div>
                        {Number(d.discount_pct) > 0 && (
                          <div className="tabular text-xs text-muted-foreground line-through">
                            {formatGHS(d.avg_30d)}
                          </div>
                        )}
                      </div>
                      {Number(d.discount_pct) > 0 && (
                        <span className="tabular rounded-md bg-primary/15 px-2 py-1 text-xs font-semibold text-primary">
                          −{formatPercent(d.discount_pct)}
                        </span>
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
                  className="absolute right-2 top-2 rounded-full border border-border bg-background/80 p-2 text-muted-foreground opacity-0 backdrop-blur transition-all hover:bg-primary hover:text-primary-foreground focus:opacity-100 group-hover:opacity-100"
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
          <Link to="/deals" className="inline-flex items-center gap-1 text-sm text-muted-foreground">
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
