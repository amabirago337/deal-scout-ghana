import { catalogPageHeaders } from "@/lib/catalog-cache";
import { createFileRoute, Link, useNavigate, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ChevronDown, SlidersHorizontal, X, Search as SearchIcon } from "lucide-react";
import { z } from "zod";
import { getCategoryPageData, type CategoryPageData, type AttrFacet, type SearchParams } from "@/lib/api.server";
import { ProductCard, type ProductCardData } from "@/components/product-card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatGHS } from "@/lib/format";
import { cn } from "@/lib/utils";

const filterSchema = z.object({
  q: z.string().catch("").default(""),
  category: z.string().catch("").default(""),
  brand: z.string().catch("").default(""),
  location: z.string().catch("").default(""),
  min: z.number().catch(0).default(0),
  max: z.number().catch(0).default(0),
  sort: z.enum(["relevance", "price_asc", "price_desc", "discount"]).catch("price_asc").default("price_asc"),
  attrs: z.record(z.string(), z.string()).catch({}).default({}),
});

type FilterInput = z.infer<typeof filterSchema>;

const getCategoryPage = createServerFn({ method: "GET" })
  .validator((input: unknown) =>
    filterSchema.extend({ slug: z.string().min(1) }).parse(input)
  )
  .handler(async ({ data }): Promise<CategoryPageData> =>
    getCategoryPageData(data as SearchParams & { slug: string })
  );

export const Route = createFileRoute("/category/$slug")({
  headers: catalogPageHeaders,
  staleTime: 30_000,
  preloadStaleTime: 30_000,
  validateSearch: filterSchema,
  loaderDeps: ({ search }) => search,
  loader: async ({ params, deps }) => {
    try {
      return await getCategoryPage({ data: { ...deps, slug: params.slug } });
    } catch {
      throw notFound();
    }
  },
  component: CategoryPage,
  head: ({ loaderData }) => {
    const name = loaderData?.category.name ?? "Category";
    const count = loaderData?.results.total ?? 0;
    const title = `${name} in Ghana — Compare ${count} prices | PriceWise GH`;
    const description = `Compare ${name.toLowerCase()} prices across Ghana's top vendors. Filter by brand, price, condition and location. ${count} products listed.`;

    const itemList = {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: `${name} in Ghana`,
      numberOfItems: count,
      itemListElement: (loaderData?.results.products ?? []).slice(0, 30).map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: `/product/${p.slug}`,
        name: p.name,
      })),
    };

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      scripts: [{ type: "application/ld+json", children: JSON.stringify(itemList) }],
    };
  },
  notFoundComponent: () => (
    <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
      <h1 className="display text-3xl font-extrabold">Category not found</h1>
      <p className="mt-2 text-muted-foreground">Try one of the categories on the homepage.</p>
      <Link to="/" className="mt-6 inline-block text-sm font-semibold underline">Back to home</Link>
    </div>
  ),
});

const AXIS_LABEL: Record<string, string> = {
  condition: "Condition",
  storage: "Storage",
  color: "Colour",
  size: "Size",
  ram: "RAM",
  capacity: "Capacity",
};
const labelForAxis = (slug: string) =>
  AXIS_LABEL[slug] ?? slug.charAt(0).toUpperCase() + slug.slice(1).replace(/_/g, " ");

const PRICE_BANDS: Array<{ label: string; min: number; max: number }> = [
  { label: "Under ₵500", min: 0, max: 500 },
  { label: "₵500 – ₵1,500", min: 500, max: 1500 },
  { label: "₵1,500 – ₵5,000", min: 1500, max: 5000 },
  { label: "₵5,000 – ₵15,000", min: 5000, max: 15000 },
  { label: "Over ₵15,000", min: 15000, max: 0 },
];

const LOCATIONS = ["Accra", "Kumasi", "Tema", "Takoradi"] as const;

function CategoryPage() {
  const { category, ancestors, subcategories, results } = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/category/$slug" });
  const [mobileFilters, setMobileFilters] = useState(false);
  const [brandQuery, setBrandQuery] = useState("");

  const update = (patch: Partial<FilterInput>) =>
    navigate({ search: (prev: FilterInput) => ({ ...prev, ...patch }) });

  const setAttr = (slug: string, value: string | null) =>
    navigate({
      search: (prev: FilterInput) => {
        const next = { ...(prev.attrs ?? {}) };
        if (value) next[slug] = value;
        else delete next[slug];
        return { ...prev, attrs: next };
      },
    });

  const clearAll = () =>
    navigate({
      search: { q: "", category: "", brand: "", location: "", min: 0, max: 0, sort: "price_asc", attrs: {} },
    });

  const attrs = search.attrs ?? {};
  const locations = results.locations.length
    ? results.locations
    : LOCATIONS.map((l) => ({ location: l, count: 0 }));

  const activeFilters = [
    search.category && search.category !== category.slug
      ? {
          key: "cat",
          label: subcategories.find((s) => s.slug === search.category)?.name ?? search.category,
          onClear: () => update({ category: "" }),
        }
      : null,
    search.brand ? { key: "brand", label: search.brand, onClear: () => update({ brand: "" }) } : null,
    search.location ? { key: "loc", label: search.location, onClear: () => update({ location: "" }) } : null,
    search.min > 0 ? { key: "min", label: `from ${formatGHS(search.min)}`, onClear: () => update({ min: 0 }) } : null,
    search.max > 0 ? { key: "max", label: `up to ${formatGHS(search.max)}`, onClear: () => update({ max: 0 }) } : null,
    search.q ? { key: "q", label: `“${search.q}”`, onClear: () => update({ q: "" }) } : null,
    ...Object.entries(attrs).map(([slug, value]) => ({
      key: `attr-${slug}`,
      label: `${labelForAxis(slug)}: ${value}`,
      onClear: () => setAttr(slug, null),
    })),
  ].filter(Boolean) as { key: string; label: string; onClear: () => void }[];

  const brands = results.brands.filter((b) =>
    b.brand.toLowerCase().includes(brandQuery.trim().toLowerCase())
  );

  const filterPanel = (
    <div className="space-y-2">
      <div className="flex items-center justify-between px-1 pb-1">
        <h2 className="display text-base font-extrabold">Filters</h2>
        {activeFilters.length > 0 ? (
          <button type="button" onClick={clearAll} className="text-xs font-semibold underline">
            Clear all
          </button>
        ) : null}
      </div>

      {subcategories.length > 0 ? (
        <FilterSection title="Subcategory" count={search.category && search.category !== category.slug ? 1 : 0}>
          <ul className="space-y-0.5">
            <CheckRow
              label={`All ${category.name}`}
              checked={!search.category || search.category === category.slug}
              onToggle={() => update({ category: "" })}
            />
            {subcategories.map((s) => (
              <CheckRow
                key={s.slug}
                label={s.name}
                checked={search.category === s.slug}
                onToggle={() => update({ category: search.category === s.slug ? "" : s.slug })}
              />
            ))}
          </ul>
        </FilterSection>
      ) : null}

      <FilterSection title="Price" count={(search.min > 0 ? 1 : 0) + (search.max > 0 ? 1 : 0)}>
        <div className="flex items-center gap-2">
          <Input
            type="number"
            min={0}
            inputMode="numeric"
            placeholder={results.priceMin > 0 ? String(results.priceMin) : "Min"}
            defaultValue={search.min || ""}
            key={`min-${search.min}`}
            onBlur={(e) => update({ min: parseInt(e.target.value, 10) || 0 })}
            className="tabular h-9 rounded-xl"
          />
          <span className="text-xs text-muted-foreground">to</span>
          <Input
            type="number"
            min={0}
            inputMode="numeric"
            placeholder={results.priceMax > 0 ? String(results.priceMax) : "Max"}
            defaultValue={search.max || ""}
            key={`max-${search.max}`}
            onBlur={(e) => update({ max: parseInt(e.target.value, 10) || 0 })}
            className="tabular h-9 rounded-xl"
          />
        </div>
        <ul className="mt-2 space-y-0.5">
          {PRICE_BANDS.map((b) => (
            <CheckRow
              key={b.label}
              label={b.label}
              checked={search.min === b.min && search.max === b.max}
              onToggle={() =>
                search.min === b.min && search.max === b.max
                  ? update({ min: 0, max: 0 })
                  : update({ min: b.min, max: b.max })
              }
            />
          ))}
        </ul>
        {results.priceMin > 0 && results.priceMax > 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">
            Available range: {formatGHS(results.priceMin)} – {formatGHS(results.priceMax)}
          </p>
        ) : null}
      </FilterSection>

      <FilterSection title="Brand" count={search.brand ? 1 : 0}>
        {results.brands.length > 4 ? (
          <Input
            value={brandQuery}
            onChange={(e) => setBrandQuery(e.target.value)}
            placeholder="Search brands"
            className="mb-2 h-9 rounded-xl"
          />
        ) : null}
        {brands.length === 0 ? (
          <p className="text-xs text-muted-foreground">No brands match</p>
        ) : (
          <ul className="max-h-64 space-y-0.5 overflow-y-auto pr-1">
            {brands.map((b) => (
              <CheckRow
                key={b.brand}
                label={b.brand}
                count={b.count}
                checked={search.brand === b.brand}
                onToggle={() => update({ brand: search.brand === b.brand ? "" : b.brand })}
              />
            ))}
          </ul>
        )}
      </FilterSection>

      {(results.attrFacets ?? []).map((facet: AttrFacet) => (
        <FilterSection
          key={facet.slug}
          title={labelForAxis(facet.slug)}
          count={attrs[facet.slug] ? 1 : 0}
        >
          <ul className="max-h-64 space-y-0.5 overflow-y-auto pr-1">
            {facet.values.map((v) => (
              <CheckRow
                key={v.value}
                label={v.value}
                count={v.count}
                checked={attrs[facet.slug] === v.value}
                onToggle={() => setAttr(facet.slug, attrs[facet.slug] === v.value ? null : v.value)}
              />
            ))}
          </ul>
        </FilterSection>
      ))}

      <FilterSection title="Vendor location" count={search.location ? 1 : 0}>
        <ul className="space-y-0.5">
          {locations.map((l) => (
            <CheckRow
              key={l.location || "unknown"}
              label={l.location || "Unknown"}
              count={l.count || undefined}
              checked={search.location === l.location}
              onToggle={() => update({ location: search.location === l.location ? "" : l.location })}
            />
          ))}
        </ul>
      </FilterSection>

      <FilterSection title="Keyword" count={search.q ? 1 : 0} defaultOpen={false}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const el = (e.currentTarget.elements.namedItem("kw") as HTMLInputElement | null);
            update({ q: el?.value ?? "" });
          }}
          className="flex gap-2"
        >
          <Input name="kw" defaultValue={search.q} placeholder="e.g. 256gb used" className="h-9 rounded-xl" />
          <Button type="submit" size="sm" className="h-9 rounded-xl">Go</Button>
        </form>
      </FilterSection>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 sm:py-8">
      <nav className="mb-3 flex flex-wrap items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Link to="/" className="hover:text-foreground">Home</Link>
        <span>/</span>
        <Link to="/categories" className="hover:text-foreground">Categories</Link>
        {ancestors.map((a) => (
          <span key={a.slug} className="flex items-center gap-1.5">
            <span>/</span>
            <Link to="/category/$slug" params={{ slug: a.slug }} className="hover:text-foreground">
              {a.name}
            </Link>
          </span>
        ))}
        <span>/</span>
        <span className="text-foreground">{category.name}</span>
      </nav>

      <h1 className="display text-3xl font-extrabold tracking-tight sm:text-4xl">
        {category.name} in Ghana
      </h1>
      <p className="mt-1.5 text-sm text-muted-foreground sm:text-base">
        Compare {results.total} {results.total === 1 ? "product" : "products"} from vendors across Ghana.
      </p>

      {activeFilters.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {activeFilters.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={f.onClear}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-elevated px-3 py-1 text-xs font-semibold hover:bg-secondary"
            >
              {f.label}
              <X className="h-3 w-3" />
            </button>
          ))}
          <button type="button" onClick={clearAll} className="ml-1 text-xs font-semibold underline">
            Clear all
          </button>
        </div>
      ) : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-[280px_1fr]">
        <aside className="hidden lg:block">
          <div className="sticky top-20 rounded-3xl border border-border bg-surface-elevated p-4">
            {filterPanel}
          </div>
        </aside>

        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <Button
              type="button"
              variant="outline"
              className="h-10 rounded-full lg:hidden"
              onClick={() => setMobileFilters(true)}
            >
              <SlidersHorizontal className="mr-2 h-4 w-4" />
              Filters{activeFilters.length ? ` (${activeFilters.length})` : ""}
            </Button>
            <p className="hidden text-sm font-semibold lg:block">
              {results.products.length} shown · {results.total} total
            </p>
            <select
              value={search.sort}
              onChange={(e) => update({ sort: e.target.value as FilterInput["sort"] })}
              className="h-10 rounded-full border border-border bg-surface-elevated px-4 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="discount">Biggest discount</option>
              <option value="relevance">Popularity</option>
            </select>
          </div>

          {results.products.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border bg-surface/40 p-12 text-center">
              <SearchIcon className="mx-auto h-8 w-8 text-muted-foreground" />
              <h2 className="display mt-3 text-lg font-extrabold">No products match these filters</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Try removing a filter or widening the price range.
              </p>
              {activeFilters.length > 0 ? (
                <Button onClick={clearAll} className="mt-4 rounded-full">Clear all filters</Button>
              ) : null}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {results.products.map((p: ProductCardData) => (
                <ProductCard key={p.slug} p={p} />
              ))}
            </div>
          )}
        </div>
      </div>

      {mobileFilters ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close filters"
            className="absolute inset-0 bg-foreground/40"
            onClick={() => setMobileFilters(false)}
          />
          <div className="absolute inset-y-0 left-0 w-[88%] max-w-sm overflow-y-auto bg-background p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="display text-lg font-extrabold">Filters</span>
              <button type="button" onClick={() => setMobileFilters(false)} aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>
            {filterPanel}
            <Button className="mt-4 w-full rounded-full" onClick={() => setMobileFilters(false)}>
              Show {results.total} results
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function FilterSection({
  title,
  count = 0,
  defaultOpen = true,
  children,
}: {
  title: string;
  count?: number;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-t border-border py-3 first:border-t-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-1 text-left"
      >
        <span className="text-sm font-bold">
          {title}
          {count > 0 ? <span className="ml-1.5 text-xs font-semibold text-muted-foreground">({count})</span> : null}
        </span>
        <ChevronDown className={cn("h-4 w-4 transition-transform", open ? "rotate-180" : "")} />
      </button>
      {open ? <div className="mt-2 px-1">{children}</div> : null}
    </div>
  );
}

function CheckRow({
  label,
  count,
  checked,
  onToggle,
}: {
  label: string;
  count?: number;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left text-sm hover:bg-secondary"
      >
        <span
          className={cn(
            "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
            checked ? "border-foreground bg-foreground text-background" : "border-border bg-surface-elevated"
          )}
        >
          {checked ? (
            <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M2.5 6.3 4.8 8.6 9.5 3.9" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : null}
        </span>
        <span className={cn("flex-1 capitalize", checked && "font-semibold")}>{label}</span>
        {count !== undefined ? (
          <span className="tabular text-xs text-muted-foreground">{count}</span>
        ) : null}
      </button>
    </li>
  );
}
