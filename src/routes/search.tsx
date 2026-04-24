import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Search as SearchIcon, SlidersHorizontal, X } from "lucide-react";
import { z } from "zod";
import { zodValidator, fallback } from "@tanstack/zod-adapter";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { ProductCard, type ProductCardData } from "@/components/product-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatGHS } from "@/lib/format";
import { cn } from "@/lib/utils";

const CATEGORIES = ["phones", "tvs", "laptops", "audio", "appliances"] as const;
const LOCATIONS = ["Accra", "Kumasi", "Tema", "Takoradi"] as const;

type SearchResults = {
  products: ProductCardData[];
  total: number;
  brands: { brand: string; count: number }[];
  locations: { location: string; count: number }[];
  priceMin: number;
  priceMax: number;
};

const searchSchema = z.object({
  q: fallback(z.string(), "").default(""),
  category: fallback(z.string(), "").default(""),
  brand: fallback(z.string(), "").default(""),
  location: fallback(z.string(), "").default(""),
  min: fallback(z.number(), 0).default(0),
  max: fallback(z.number(), 0).default(0),
  sort: fallback(z.enum(["relevance", "price_asc", "price_desc", "discount"]), "relevance").default("relevance"),
});

type SearchInput = z.infer<typeof searchSchema>;

const runSearch = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => searchSchema.parse(input))
  .handler(async ({ data: q }): Promise<SearchResults> => {
    const sb = supabaseAdmin;

    // 1. Find candidate product IDs by text/brand/category match
    let productQuery = sb.from("products").select("id, slug, name, brand, image_url, category");

    if (q.q.trim()) {
      const term = q.q.trim();
      // ILIKE across name + brand for fuzzy-ish matching
      productQuery = productQuery.or(
        `name.ilike.%${term}%,brand.ilike.%${term}%`
      );
    }
    if (q.category && (CATEGORIES as readonly string[]).includes(q.category)) {
      productQuery = productQuery.eq("category", q.category as (typeof CATEGORIES)[number]);
    }
    if (q.brand) {
      productQuery = productQuery.eq("brand", q.brand);
    }

    const { data: candidates } = await productQuery.limit(500);
    const products = candidates ?? [];
    const productIds = products.map((p) => p.id);

    if (productIds.length === 0) {
      return { products: [], total: 0, brands: [], locations: [], priceMin: 0, priceMax: 0 };
    }

    // 2. Fetch all prices for candidate products with vendor info
    const { data: priceRows } = await sb
      .from("prices")
      .select("product_id, price_ghs, in_stock, vendors!inner(location)")
      .in("product_id", productIds);

    type PR = { product_id: string; price_ghs: number | string; in_stock: boolean; vendors: { location: string } | null };
    const rows = (priceRows ?? []) as PR[];

    // Aggregate per product
    const agg = new Map<string, { best: number; count: number; locations: Set<string> }>();
    for (const r of rows) {
      const price = Number(r.price_ghs);
      const loc = r.vendors?.location ?? "";
      const cur = agg.get(r.product_id);
      if (!cur) {
        agg.set(r.product_id, { best: price, count: 1, locations: new Set([loc]) });
      } else {
        cur.count += 1;
        cur.locations.add(loc);
        if (price < cur.best) cur.best = price;
      }
    }

    // 3. Fetch deal scores for sorting/discount badges
    const { data: deals } = await sb
      .from("deal_scores")
      .select("product_id, avg_30d, discount_pct")
      .in("product_id", productIds);
    const dealMap = new Map<string, { avg_30d: number; discount_pct: number }>();
    (deals ?? []).forEach((d) => {
      dealMap.set(d.product_id, {
        avg_30d: Number(d.avg_30d),
        discount_pct: Number(d.discount_pct),
      });
    });

    // 4. Compute facets BEFORE applying location/price filters (so user can still see counts)
    const brandCounts = new Map<string, number>();
    let priceMin = Infinity;
    let priceMax = -Infinity;
    for (const p of products) {
      const a = agg.get(p.id);
      if (!a) continue;
      brandCounts.set(p.brand, (brandCounts.get(p.brand) ?? 0) + 1);
      if (a.best < priceMin) priceMin = a.best;
      if (a.best > priceMax) priceMax = a.best;
    }

    const locationCounts = new Map<string, number>();
    for (const r of rows) {
      const loc = r.vendors?.location;
      if (loc) locationCounts.set(loc, (locationCounts.get(loc) ?? 0) + 1);
    }

    // 5. Apply price + location filters
    const minP = q.min > 0 ? q.min : 0;
    const maxP = q.max > 0 ? q.max : Infinity;
    const wantLocation = q.location;

    const filtered = products.filter((p) => {
      const a = agg.get(p.id);
      if (!a) return false;
      if (a.best < minP || a.best > maxP) return false;
      if (wantLocation && !a.locations.has(wantLocation)) return false;
      return true;
    });

    // 6. Build cards + sort
    const cards: ProductCardData[] = filtered.map((p) => {
      const a = agg.get(p.id)!;
      const d = dealMap.get(p.id);
      return {
        slug: p.slug,
        name: p.name,
        brand: p.brand,
        image_url: p.image_url,
        best_price: a.best,
        avg_30d: d?.avg_30d ?? null,
        discount_pct: d?.discount_pct ?? null,
        vendor_count: a.count,
      };
    });

    if (q.sort === "price_asc") cards.sort((a, b) => (a.best_price ?? 0) - (b.best_price ?? 0));
    else if (q.sort === "price_desc") cards.sort((a, b) => (b.best_price ?? 0) - (a.best_price ?? 0));
    else if (q.sort === "discount") cards.sort((a, b) => (b.discount_pct ?? 0) - (a.discount_pct ?? 0));
    // relevance: trust the DB order (recent, then by id)

    return {
      products: cards.slice(0, 60),
      total: cards.length,
      brands: Array.from(brandCounts.entries())
        .map(([brand, count]) => ({ brand, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20),
      locations: Array.from(locationCounts.entries())
        .map(([location, count]) => ({ location, count })),
      priceMin: priceMin === Infinity ? 0 : Math.floor(priceMin),
      priceMax: priceMax === -Infinity ? 0 : Math.ceil(priceMax),
    };
  });

export const Route = createFileRoute("/search")({
  validateSearch: zodValidator(searchSchema),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => runSearch({ data: deps }),
  component: SearchPage,
  head: ({ loaderData, match }) => {
    const params = match.search as SearchInput;
    const q = params.q?.trim();
    const total = loaderData?.total ?? 0;
    const title = q
      ? `${q} — ${total} results | PriceWise GH`
      : "Search products — PriceWise GH";
    const description = q
      ? `Compare ${total} ${q} products across Ghanaian vendors. Filter by brand, price, and location to find the best deal.`
      : "Search and compare prices across Ghana's top vendors. Filter by brand, price, and location.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        // Don't index empty / parameterised search results
        { name: "robots", content: q ? "index,follow" : "noindex,follow" },
      ],
    };
  },
});

function SearchPage() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/search" });
  const [query, setQuery] = useState(search.q);
  const [filtersOpen, setFiltersOpen] = useState(false);

  // Keep local input in sync if URL changes
  useEffect(() => setQuery(search.q), [search.q]);

  const update = (patch: Partial<SearchInput>) =>
    navigate({ search: (prev: SearchInput) => ({ ...prev, ...patch }) });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    update({ q: query });
  };

  const activeFilters = [
    search.category && { key: "category", label: search.category },
    search.brand && { key: "brand", label: search.brand },
    search.location && { key: "location", label: search.location },
    search.min > 0 && { key: "min", label: `≥ ${formatGHS(search.min)}` },
    search.max > 0 && { key: "max", label: `≤ ${formatGHS(search.max)}` },
  ].filter(Boolean) as { key: string; label: string }[];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {/* Sticky search bar */}
      <div className="sticky top-14 z-30 -mx-4 mb-6 border-b border-border bg-background/85 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <form onSubmit={submit} className="flex gap-2">
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search phones, TVs, laptops…"
              className="h-10 pl-9"
              autoFocus
            />
          </div>
          <Button type="submit" className="h-10">Search</Button>
          <Button
            type="button"
            variant="outline"
            className="h-10 lg:hidden"
            onClick={() => setFiltersOpen((v) => !v)}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </Button>
        </form>
        {activeFilters.length > 0 ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {activeFilters.map((f) => (
              <Badge
                key={f.key}
                variant="outline"
                className="cursor-pointer gap-1 hover:bg-accent"
                onClick={() => update({ [f.key]: f.key === "min" || f.key === "max" ? 0 : "" } as Partial<SearchInput>)}
              >
                {f.label}
                <X className="h-3 w-3" />
              </Badge>
            ))}
            <button
              type="button"
              onClick={() => navigate({ search: { q: search.q, category: "", brand: "", location: "", min: 0, max: 0, sort: "relevance" } })}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Clear all
            </button>
          </div>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        {/* Filters sidebar */}
        <aside className={cn("lg:block", filtersOpen ? "block" : "hidden")}>
          <div className="space-y-6 rounded-xl border border-border bg-surface/40 p-4">
            <FilterGroup title="Category">
              <div className="flex flex-wrap gap-1.5">
                <FilterChip
                  active={!search.category}
                  onClick={() => update({ category: "" })}
                  label="All"
                />
                {CATEGORIES.map((c) => (
                  <FilterChip
                    key={c}
                    active={search.category === c}
                    onClick={() => update({ category: search.category === c ? "" : c })}
                    label={c}
                  />
                ))}
              </div>
            </FilterGroup>

            <FilterGroup title="Price (GHS)">
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  placeholder={data.priceMin > 0 ? String(data.priceMin) : "Min"}
                  defaultValue={search.min || ""}
                  onBlur={(e) => update({ min: parseInt(e.target.value, 10) || 0 })}
                  className="h-9 tabular-nums"
                />
                <span className="text-xs text-muted-foreground">to</span>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  placeholder={data.priceMax > 0 ? String(data.priceMax) : "Max"}
                  defaultValue={search.max || ""}
                  onBlur={(e) => update({ max: parseInt(e.target.value, 10) || 0 })}
                  className="h-9 tabular-nums"
                />
              </div>
              {data.priceMin > 0 && data.priceMax > 0 ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Range: {formatGHS(data.priceMin)} – {formatGHS(data.priceMax)}
                </p>
              ) : null}
            </FilterGroup>

            <FilterGroup title="Brand">
              {data.brands.length === 0 ? (
                <p className="text-xs text-muted-foreground">No brands</p>
              ) : (
                <ul className="max-h-56 space-y-1 overflow-y-auto pr-1">
                  {data.brands.map((b: { brand: string; count: number }) => (
                    <li key={b.brand}>
                      <button
                        type="button"
                        onClick={() => update({ brand: search.brand === b.brand ? "" : b.brand })}
                        className={cn(
                          "flex w-full items-center justify-between rounded-md px-2 py-1 text-sm hover:bg-accent",
                          search.brand === b.brand && "bg-accent text-foreground"
                        )}
                      >
                        <span>{b.brand}</span>
                        <span className="tabular-nums text-xs text-muted-foreground">{b.count}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </FilterGroup>

            <FilterGroup title="Vendor location">
              <div className="flex flex-wrap gap-1.5">
                {LOCATIONS.map((loc) => (
                  <FilterChip
                    key={loc}
                    active={search.location === loc}
                    onClick={() => update({ location: search.location === loc ? "" : loc })}
                    label={loc}
                  />
                ))}
              </div>
            </FilterGroup>
          </div>
        </aside>

        {/* Results */}
        <div>
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold sm:text-2xl">
                {search.q ? (
                  <>Results for &ldquo;<span className="text-primary">{search.q}</span>&rdquo;</>
                ) : (
                  "All products"
                )}
              </h1>
              <p className="text-sm text-muted-foreground">
                {data.total} {data.total === 1 ? "match" : "matches"}
              </p>
            </div>
            <select
              value={search.sort}
              onChange={(e) => update({ sort: e.target.value as SearchInput["sort"] })}
              className="h-9 rounded-md border border-input bg-surface px-3 text-sm focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="relevance">Sort: Relevance</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="discount">Biggest discount</option>
            </select>
          </div>

          {data.products.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-surface/30 p-12 text-center">
              <SearchIcon className="mx-auto h-8 w-8 text-muted-foreground" />
              <h2 className="mt-3 font-semibold">No products found</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Try a different search term or remove some filters.
              </p>
              <div className="mt-4">
                <Link to="/" className="text-sm text-primary hover:underline">
                  Browse the homepage
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {data.products.map((p: ProductCardData) => (
                <ProductCard key={p.slug} p={p} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function FilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
      {children}
    </div>
  );
}

function FilterChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-2.5 py-1 text-xs capitalize transition-colors",
        active
          ? "border-primary/40 bg-primary/15 text-primary"
          : "border-border bg-surface text-muted-foreground hover:bg-accent hover:text-foreground"
      )}
    >
      {label}
    </button>
  );
}
