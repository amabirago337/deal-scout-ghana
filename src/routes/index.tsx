import { catalogPageHeaders } from "@/lib/catalog-cache";
import { LazyImage } from "@/components/lazy-image";
import { PesewaLoaderBlock } from "@/components/pesewa-loader";
import { Await, createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Suspense, useRef, useState } from "react";
import { supabasePublic as supabase } from "@/integrations/supabase/public.server";
import { formatGHS, formatPercent } from "@/lib/format";
import { Search, TrendingDown, ArrowRight, Bell, Layers, ChevronLeft, ChevronRight } from "lucide-react";
import { getCategoryIcon } from "@/lib/category-icons";

import { cached, CACHE_KEYS } from "@/lib/edge-cache.server";
import { AlertModal } from "@/components/alert-modal";

const HOME_CACHE_TTL = 60; // seconds

const loadHomeData = async () => {
  const [trending, stats, productRows, categoryRows] = await Promise.all([
    supabase
      .from("deal_scores")
      .select("product_id, current_best_price, avg_30d, discount_pct, label, products!inner(slug, name, brand, category, image_url)")
      .gt("discount_pct", 0)
      .order("discount_pct", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(8),
    Promise.all([
      supabase.from("vendors").select("*", { count: "exact", head: true }),
      supabase.from("deal_scores").select("discount_pct").gt("discount_pct", 0),
    ]),
    supabase.from("products").select("category, categories", { count: "exact" }),
    supabase.from("categories").select("id, slug, name, parent_id, sort_order").order("sort_order").order("name"),
  ]);

  const [vCount, scores] = stats;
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

  const priceDrops = trending.data ?? [];
  const currentOffers = priceDrops.length === 0
    ? await supabase
        .from("prices")
        .select("product_id, price_ghs, products!inner(slug, name, brand, category, image_url)")
        .eq("in_stock", true)
        .order("price_ghs")
        .limit(80)
    : null;
  const featuredOffers = new Map<string, (typeof priceDrops)[number]>();
  for (const offer of currentOffers?.data ?? []) {
    if (featuredOffers.has(offer.product_id)) continue;
    featuredOffers.set(offer.product_id, {
      product_id: offer.product_id,
      current_best_price: offer.price_ghs,
      avg_30d: offer.price_ghs,
      discount_pct: 0,
      label: "fair",
      products: offer.products,
    });
    if (featuredOffers.size === 8) break;
  }

  return {
    trending: priceDrops.length > 0 ? priceDrops : [...featuredOffers.values()],
    hasPriceDrops: priceDrops.length > 0,
    stats: {
      products: productRows.count ?? 0,
      vendors: vCount.count ?? 0,
      avgSavings,
    },
    topCategories: topCats,
    totalCategoryCount: allCats.filter((c) => !c.parent_id).length,
  };
};

const getHomeData = createServerFn({ method: "GET" }).handler(async () => {
  return cached(CACHE_KEYS.homeData, HOME_CACHE_TTL, loadHomeData);
});

export const Route = createFileRoute("/")({
  headers: catalogPageHeaders,
  staleTime: 30_000,
  preloadStaleTime: 30_000,
  loader: () => ({ home: getHomeData() }),
  component: HomePage,
  head: () => ({
    meta: [
      { title: "Every Pesewa — Compare prices, find the best deals" },
      { name: "description", content: "Compare phones, TVs, laptops, and appliances across Ghana's top vendors. Track prices and save more." },
    ],
  }),
});

const MAX_HOME_CATEGORIES = 10;
const CATEGORY_CARD_WIDTH = 160; // px

// Homepage curation: hide these top-level categories, and pin these to the front.
const HOME_HIDDEN_CATEGORIES = ["beauty"];
const HOME_PINNED_CATEGORIES = ["mobile-devices"];

const TILE_TINTS = ["bg-gold", "bg-sage", "bg-mint", "bg-sand", "bg-secondary"] as const;

function HomePage() {
  const { home } = Route.useLoaderData();

  return (
    <div className="mx-auto max-w-[1400px] px-4 sm:px-8">
      {/* HERO */}
      <section className="pt-8 sm:pt-12">
        <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
          <div className="flex flex-col justify-between rounded-2xl bg-primary p-7 text-primary-foreground sm:p-12">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full bg-primary-foreground/10 px-3 py-1.5 text-xs font-bold">
                <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-mint" />
                <Suspense fallback={<span className="inline-block h-4 w-40" aria-hidden="true" />}>
                  <Await promise={home}>{({ stats }) => `${stats.products} products · ${stats.vendors} vendors tracked`}</Await>
                </Suspense>
              </span>
              <h1 className="mt-6 text-[2.5rem] leading-[0.95] sm:text-6xl">
                Compare prices.
                <br />
                <span className="text-gold">Never overpay</span> again.
              </h1>
              <p className="mt-5 max-w-lg text-base leading-relaxed text-primary-foreground/70">
                Search thousands of products from Ghana&apos;s leading vendors — every variant, every
                offer, one honest price.
              </p>
            </div>

            <form action="/search" method="get" className="relative mt-9 max-w-xl">
              <input
                name="q"
                type="search"
                placeholder="Try iPhone 17 Pro, Hisense 50&quot; TV…"
                className="h-14 w-full rounded-full bg-card pl-6 pr-16 text-[15px] font-medium text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground focus:ring-4 focus:ring-gold/60"
              />
              <button
                type="submit"
                aria-label="Search"
                className="absolute right-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-primary text-primary-foreground"
              >
                <Search className="h-4.5 w-4.5" strokeWidth={2.5} />
              </button>
            </form>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-1">
            <div className="flex flex-col justify-between rounded-2xl bg-mint p-7 text-foreground sm:p-8">
              <div className="text-xs font-bold uppercase tracking-[0.14em]">Average savings</div>
              <div className="tabular display mt-6 text-6xl leading-none">
                <Suspense fallback={<span className="inline-block h-[1em]" aria-hidden="true" />}>
                  <Await promise={home}>{({ stats }) => formatPercent(stats.avgSavings)}</Await>
                </Suspense>
              </div>
              <p className="mt-3 text-sm font-medium leading-relaxed opacity-80">
                What shoppers cut off the 30-day average price by buying at the right vendor.
              </p>
            </div>
            <Link
              to="/deals"
              className="tile-lift flex flex-col justify-between rounded-2xl bg-gold p-7 text-foreground sm:p-8"
            >
              <div className="text-xs font-bold uppercase tracking-[0.14em]">Today&apos;s drops</div>
              <div className="display mt-6 text-3xl leading-tight sm:text-4xl">
                See the biggest price drops
              </div>
              <span className="mt-5 inline-flex items-center gap-2 text-sm font-extrabold">
                Browse deals <ArrowRight className="h-4 w-4" strokeWidth={2.75} />
              </span>
            </Link>
          </div>
        </div>
      </section>

      <Suspense fallback={<PesewaLoaderBlock label="Finding today's best prices…" />}>
        <Await promise={home}>{(data) => <HomeCatalog data={data} />}</Await>
      </Suspense>

      {/* HOW IT WORKS */}
      <section className="pt-16">
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { n: "01", t: "Search any product", d: "Type a model, brand or category — variants like 256GB or Used are understood." },
            { n: "02", t: "Compare every offer", d: "We list each vendor's price side by side, with 30-day price history." },
            { n: "03", t: "Buy at the best price", d: "Set an alert and we'll message you the moment the price drops." },
          ].map((s, i) => (
            <div
              key={s.n}
              className={`rounded-2xl p-7 sm:p-8 ${i === 1 ? "bg-sage text-foreground" : "bg-card border border-border"}`}
            >
              <div className="tabular display text-4xl opacity-30">{s.n}</div>
              <h3 className="mt-4 text-xl">{s.t}</h3>
              <p className="mt-2 text-sm font-medium leading-relaxed text-muted-foreground">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

    </div>
  );
}

function HomeCatalog({ data }: { data: Awaited<ReturnType<typeof loadHomeData>> }) {
  const { trending, hasPriceDrops, topCategories, totalCategoryCount } = data;
  const categoryScrollRef = useRef<HTMLDivElement>(null);
  const [alertFor, setAlertFor] = useState<{ id: string; name: string; price: number } | null>(null);

  const visibleCategories = topCategories.filter(
    (c: { slug: string }) => !HOME_HIDDEN_CATEGORIES.includes(c.slug),
  );
  const orderedCategories = [
    ...HOME_PINNED_CATEGORIES.map((slug) => visibleCategories.find((c: { slug: string }) => c.slug === slug)).filter(
      Boolean,
    ),
    ...visibleCategories.filter((c: { slug: string }) => !HOME_PINNED_CATEGORIES.includes(c.slug)),
  ] as typeof topCategories;

  const shownCategories = orderedCategories.slice(0, MAX_HOME_CATEGORIES);
  const hasMore = totalCategoryCount > shownCategories.length || topCategories.length === 0;


  return (
    <>
      {/* CATEGORIES */}
      <section className="pt-16">
        <div className="mb-6 flex items-end justify-between gap-4">
          <h2 className="text-2xl sm:text-4xl">Browse categories</h2>
          <div className="hidden items-center gap-2 sm:flex">
            <button
              type="button"
              onClick={() => categoryScrollRef.current?.scrollBy({ left: -CATEGORY_CARD_WIDTH * 2, behavior: "smooth" })}
              className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-muted"
              aria-label="Scroll categories left"
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={2.5} />
            </button>
            <button
              type="button"
              onClick={() => categoryScrollRef.current?.scrollBy({ left: CATEGORY_CARD_WIDTH * 2, behavior: "smooth" })}
              className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-muted"
              aria-label="Scroll categories right"
            >
              <ChevronRight className="h-5 w-5" strokeWidth={2.5} />
            </button>
          </div>
        </div>
        {shownCategories.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-input bg-card p-10 text-center text-sm text-muted-foreground">
            No categories yet — admins can add them in the dashboard.
          </div>
        ) : (
          <div className="relative">
            <div
              ref={categoryScrollRef}
              className="flex gap-3 overflow-x-auto scroll-smooth py-2 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
            >
              {shownCategories.map((c: { slug: string; name: string; productCount: number }, i: number) => {
                const CategoryIcon = getCategoryIcon(c.slug, c.name);
                return (
                <Link
                  key={c.slug}
                  to="/category/$slug"
                  params={{ slug: c.slug }}
                  className="tile-lift group flex w-[160px] min-w-[160px] snap-start flex-col items-center gap-4 rounded-2xl border border-border bg-card p-6 text-center"
                >
                  <span
                    className={`grid h-16 w-16 place-items-center rounded-full text-foreground ${TILE_TINTS[i % TILE_TINTS.length]}`}
                  >
                    <CategoryIcon className="h-6 w-6" strokeWidth={2.25} />
                  </span>

                  <span className="text-sm font-bold capitalize leading-snug tracking-tight">{c.name}</span>
                  <span className="tabular -mt-3 text-xs font-medium text-muted-foreground">
                    {c.productCount} {c.productCount === 1 ? "product" : "products"}
                  </span>
                </Link>
                );
              })}

              {hasMore && (
                <Link
                  to="/categories"
                  className="tile-lift group flex w-[160px] min-w-[160px] snap-start flex-col items-center gap-4 rounded-2xl border border-dashed border-input bg-card p-6 text-center"
                >
                  <span className="grid h-16 w-16 place-items-center rounded-full bg-secondary text-foreground">
                    <Layers className="h-6 w-6" strokeWidth={2.25} />
                  </span>
                  <span className="text-sm font-bold tracking-tight">See more</span>
                  <span className="-mt-3 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                    All categories <ArrowRight className="h-3 w-3" />
                  </span>
                </Link>
              )}
            </div>
            <button
              type="button"
              onClick={() => categoryScrollRef.current?.scrollBy({ left: -CATEGORY_CARD_WIDTH * 2, behavior: "smooth" })}
              className="absolute left-0 top-1/2 z-10 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-border bg-card text-foreground shadow-sm transition-colors hover:bg-muted sm:hidden"
              aria-label="Scroll categories left"
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={2.5} />
            </button>
            <button
              type="button"
              onClick={() => categoryScrollRef.current?.scrollBy({ left: CATEGORY_CARD_WIDTH * 2, behavior: "smooth" })}
              className="absolute right-0 top-1/2 z-10 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-border bg-card text-foreground shadow-sm transition-colors hover:bg-muted sm:hidden"
              aria-label="Scroll categories right"
            >
              <ChevronRight className="h-5 w-5" strokeWidth={2.5} />
            </button>
          </div>
        )}
      </section>

      {/* TRENDING DEALS */}
      <section className="pt-16">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-mint px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.12em] text-foreground">
              <TrendingDown className="h-3.5 w-3.5" strokeWidth={2.75} />
              {hasPriceDrops ? "Price drops" : "Current offers"}
            </div>
            <h2 className="mt-3 text-2xl sm:text-4xl">{hasPriceDrops ? "Biggest price drops today" : "Compare current offers"}</h2>
          </div>
          <Link
            to={hasPriceDrops ? "/deals" : "/search"}
            className="btn-outline-ink hidden shrink-0 items-center gap-1.5 px-4 py-2 text-sm sm:inline-flex"
          >
            {hasPriceDrops ? "See all deals" : "Browse products"} <ArrowRight className="h-4 w-4" strokeWidth={2.5} />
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
                  className="tile-lift flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card"
                >
                  <div className="relative aspect-[4/3] overflow-hidden p-5">
                    {product.image_url && (
                      <LazyImage
                        src={product.image_url}
                        alt={product.name}
                        className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                    )}
                    {Number(d.discount_pct) > 0 && (
                      <span className="tabular absolute left-4 top-4 rounded-full bg-mint px-2.5 py-1 text-[11px] font-extrabold text-foreground">
                        −{formatPercent(d.discount_pct)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-1.5 px-5 pb-5">
                    <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">{product.brand}</div>
                    <div className="line-clamp-2 text-[15px] font-bold leading-snug tracking-tight">{product.name}</div>
                    <div className="mt-auto flex items-baseline gap-2 pt-4">
                      <div className="tabular display text-xl font-extrabold">{formatGHS(d.current_best_price)}</div>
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
                  className="absolute right-4 top-4 rounded-full border-[1.5px] border-foreground bg-card p-2 text-foreground transition-colors hover:bg-primary hover:text-primary-foreground focus:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                  aria-label={`Set price alert for ${product.name}`}
                  title="Set price drop alert"
                >
                  <Bell className="h-4 w-4" strokeWidth={2.5} />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {alertFor && (
        <AlertModal
          open={!!alertFor}
          onClose={() => setAlertFor(null)}
          productId={alertFor.id}
          productName={alertFor.name}
          currentPrice={alertFor.price}
        />
      )}
    </>
  );
}
