import { catalogPageHeaders } from "@/lib/catalog-cache";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Search as SearchIcon, SlidersHorizontal, X, Sparkles } from "lucide-react";
import { z } from "zod";
import { searchProducts, type SearchResults, type SearchParams, type AttrFacet } from "@/lib/api.server";
import { ProductCard, type ProductCardData } from "@/components/product-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatGHS } from "@/lib/format";
import { cn } from "@/lib/utils";

const LOCATIONS = ["Accra", "Kumasi", "Tema", "Takoradi"] as const;

// Attribute filters live in a JSON-encoded search param so the schema scales
// to any axis (storage, condition, color, size…) without a separate field per axis.
const attrsSchema = z.record(z.string(), z.string()).catch({}).default({});

const searchSchema = z.object({
  q: z.string().catch("").default(""),
  category: z.string().catch("").default(""),
  brand: z.string().catch("").default(""),
  location: z.string().catch("").default(""),
  min: z.number().catch(0).default(0),
  max: z.number().catch(0).default(0),
  sort: z.enum(["relevance", "price_asc", "price_desc", "discount"]).catch("relevance").default("relevance"),
  attrs: attrsSchema,
});

type SearchInput = z.infer<typeof searchSchema>;

const runSearch = createServerFn({ method: "GET" })
  .validator((input: unknown) => searchSchema.parse(input))
  .handler(async ({ data: q }): Promise<SearchResults> => {
    return searchProducts(q as SearchParams);
  });

export const Route = createFileRoute("/search")({
  headers: catalogPageHeaders,
  staleTime: 30_000,
  preloadStaleTime: 30_000,
  validateSearch: searchSchema,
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
      ? `Compare ${total} ${q} products across Ghanaian vendors. Filter by brand, price, condition, storage, and location.`
      : "Search and compare prices across Ghana's top vendors. Filter by brand, price, and location.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { name: "robots", content: q ? "index,follow" : "noindex,follow" },
      ],
    };
  },
});

const AXIS_LABEL: Record<string, string> = {
  condition: "Condition",
  storage: "Storage",
  color: "Color",
  size: "Size",
};
const labelForAxis = (slug: string) =>
  AXIS_LABEL[slug] ?? slug.charAt(0).toUpperCase() + slug.slice(1);

function SearchPage() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/search" });
  const [query, setQuery] = useState(search.q);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [categories, setCategories] = useState<{ slug: string; name: string; parent_id: string | null; id: string }[]>([]);

  useEffect(() => setQuery(search.q), [search.q]);
  useEffect(() => {
    void (async () => {
      const { supabase } = await import("@/integrations/supabase/client");
      const { data } = await supabase.from("categories").select("id, slug, name, parent_id").order("sort_order").order("name");
      if (data) setCategories(data.map((c) => ({ id: c.id, slug: c.slug, name: c.name, parent_id: c.parent_id ?? null })));
    })();
  }, []);

  const groupedCategories = (() => {
    const out: { slug: string; name: string; depth: number }[] = [];
    const walk = (parentId: string | null, depth: number) => {
      categories
        .filter((c) => (c.parent_id ?? null) === parentId)
        .forEach((c) => {
          out.push({ slug: c.slug, name: c.name, depth });
          walk(c.id, depth + 1);
        });
    };
    walk(null, 0);
    return out;
  })();

  const update = (patch: Partial<SearchInput>) =>
    navigate({ search: (prev: SearchInput) => ({ ...prev, ...patch }) });

  const setAttr = (slug: string, value: string | null) => {
    navigate({
      search: (prev: SearchInput) => {
        const next = { ...(prev.attrs ?? {}) };
        if (value) next[slug] = value;
        else delete next[slug];
        return { ...prev, attrs: next };
      },
    });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    update({ q: query });
  };

  const attrs = search.attrs ?? {};

  const activeFilters = [
    search.category && { key: "category", label: search.category, onClear: () => update({ category: "" }) },
    search.brand && { key: "brand", label: search.brand, onClear: () => update({ brand: "" }) },
    search.location && { key: "location", label: search.location, onClear: () => update({ location: "" }) },
    search.min > 0 && { key: "min", label: `≥ ${formatGHS(search.min)}`, onClear: () => update({ min: 0 }) },
    search.max > 0 && { key: "max", label: `≤ ${formatGHS(search.max)}`, onClear: () => update({ max: 0 }) },
    ...Object.entries(attrs).map(([slug, value]) => ({
      key: `attr-${slug}`,
      label: `${labelForAxis(slug)}: ${value}`,
      onClear: () => setAttr(slug, null),
    })),
  ].filter(Boolean) as { key: string; label: string; onClear: () => void }[];

  // Smart-parsed attrs the user didn't explicitly set — show as a subtle hint
  // so they know the query was understood.
  const detectedHints = Object.entries(data.detectedAttrs ?? {}).filter(
    ([slug]) => !attrs[slug]
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="sticky top-14 z-30 -mx-4 mb-6 border-b border-border bg-background/85 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <form onSubmit={submit} className="flex gap-2">
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Try: brand new iphone 17 pro 256gb"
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
        {(activeFilters.length > 0 || detectedHints.length > 0) ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {detectedHints.map(([slug, value]) => {
              const v = String(value);
              return (
                <Badge
                  key={`hint-${slug}`}
                  variant="outline"
                  className="gap-1 border-primary/30 bg-primary/5 text-primary"
                  title="Detected from your search"
                >
                  <Sparkles className="h-3 w-3" />
                  {labelForAxis(slug)}: {v}
                  <button
                    type="button"
                    onClick={() => setAttr(slug, v)}
                    className="ml-1 text-[10px] underline-offset-2 hover:underline"
                  >
                    pin
                  </button>
                </Badge>
              );
            })}
            {activeFilters.map((f) => (
              <Badge
                key={f.key}
                variant="outline"
                className="cursor-pointer gap-1 hover:bg-accent"
                onClick={f.onClear}
              >
                {f.label}
                <X className="h-3 w-3" />
              </Badge>
            ))}
            {activeFilters.length > 0 ? (
              <button
                type="button"
                onClick={() =>
                  navigate({ search: { q: search.q, category: "", brand: "", location: "", min: 0, max: 0, sort: "relevance", attrs: {} } })
                }
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Clear all
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <aside className={cn("lg:block", filtersOpen ? "block" : "hidden")}>
          <div className="space-y-6 rounded-xl border border-border bg-surface/40 p-4">
            <FilterGroup title="Category">
              <div className="flex flex-wrap gap-1.5">
                <FilterChip
                  active={!search.category}
                  onClick={() => update({ category: "" })}
                  label="All"
                />
                {groupedCategories.map((c) => (
                  <FilterChip
                    key={c.slug}
                    active={search.category === c.slug}
                    onClick={() => update({ category: search.category === c.slug ? "" : c.slug })}
                    label={c.depth > 0 ? `↳ ${c.name}` : c.name}
                  />
                ))}
              </div>
            </FilterGroup>

            {/* Dynamic attribute filters — populated from variants in the current result set */}
            {(data.attrFacets ?? []).map((facet: AttrFacet) => (
              <FilterGroup key={facet.slug} title={labelForAxis(facet.slug)}>
                <div className="flex flex-wrap gap-1.5">
                  {facet.values.map((v: { value: string; count: number }) => {
                    const active = attrs[facet.slug] === v.value;
                    return (
                      <FilterChip
                        key={v.value}
                        active={active}
                        onClick={() => setAttr(facet.slug, active ? null : v.value)}
                        label={`${v.value} (${v.count})`}
                      />
                    );
                  })}
                </div>
              </FilterGroup>
            ))}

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
