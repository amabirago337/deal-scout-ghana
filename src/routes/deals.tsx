import { catalogPageHeaders } from "@/lib/catalog-cache";
import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Flame, Layers, Share2 } from "lucide-react";
import { supabasePublic } from "@/integrations/supabase/public.server";
import { ProductCard, type ProductCardData } from "@/components/product-card";
import { formatGHS, formatPercent } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const dealsSchema = z.object({
  category: z.string().min(1).max(80).catch("all").default("all"),
});

type DealsInput = z.infer<typeof dealsSchema>;

type DealRow = ProductCardData & {
  product_id: string;
  category: string;
  categories: string[];
  vendor_name: string | null;
  savings: number;
};

const getDeals = createServerFn({ method: "GET" })
  .validator((input: unknown) => dealsSchema.parse(input))
  .handler(async ({ data }): Promise<{ deals: DealRow[]; topDeal: DealRow | null }> => {
    const sb = supabasePublic;
    const { data: rows } = await sb
      .from("deal_scores")
      .select(
        "product_id, current_best_price, avg_30d, discount_pct, label, best_vendor_id, products!inner(slug, name, brand, category, categories, image_url), vendors(name)"
      )
      .gt("discount_pct", 0)
      .order("discount_pct", { ascending: false })
      .limit(60);
    type Row = {
      product_id: string;
      current_best_price: number | string;
      avg_30d: number | string;
      discount_pct: number | string;
      label: string;
      best_vendor_id: string | null;
      products: { slug: string; name: string; brand: string; category: string; categories: string[] | null; image_url: string | null };
      vendors: { name: string } | null;
    };
    const all = ((rows ?? []) as Row[]).map((r) => {
      const best = Number(r.current_best_price);
      const avg = Number(r.avg_30d);
      return {
        product_id: r.product_id,
        slug: r.products.slug,
        name: r.products.name,
        brand: r.products.brand,
        category: r.products.category,
        categories: r.products.categories ?? [],
        image_url: r.products.image_url,
        best_price: best,
        avg_30d: avg,
        discount_pct: Number(r.discount_pct),
        vendor_name: r.vendors?.name ?? null,
        savings: Math.max(0, avg - best),
      } satisfies DealRow;
    });

    let filtered = all;
    if (data.category !== "all") {
      const { data: allCats } = await sb.from("categories").select("id, slug, parent_id");
      const { descendantSlugs } = await import("@/lib/categories");
      const list = (allCats ?? []).map((c) => ({
        id: c.id, slug: c.slug, name: "", sort_order: 0, parent_id: c.parent_id ?? null,
      }));
      const allowed = new Set(descendantSlugs(list, data.category));
      filtered = all.filter((d) => allowed.has(d.category) || d.categories.some((s) => allowed.has(s)));
    }
    return { deals: filtered, topDeal: filtered[0] ?? null };
  });

export const Route = createFileRoute("/deals")({
  headers: catalogPageHeaders,
  staleTime: 30_000,
  preloadStaleTime: 30_000,
  validateSearch: dealsSchema,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => getDeals({ data: deps }),
  component: DealsPage,
  head: ({ loaderData, match }) => {
    const params = match.search as DealsInput;
    const cat = params.category && params.category !== "all" ? params.category : null;
    const count = loaderData?.deals.length ?? 0;
    const title = cat
      ? `Today's ${cat} deals — ${count} price drops | PriceWise GH`
      : `Today's Deals — Top ${count} price drops in Ghana | PriceWise GH`;
    const description = cat
      ? `Best ${cat} deals in Ghana right now. ${count} products with verified price drops, sorted by discount.`
      : `${count} verified price drops across phones, TVs, laptops and appliances in Ghana — sorted by biggest discount.`;

    const itemList = {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: title,
      numberOfItems: count,
      itemListElement: (loaderData?.deals ?? []).slice(0, 20).map((d, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: `/product/${d.slug}`,
        name: d.name,
      })),
    };

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
      ],
      scripts: [{ type: "application/ld+json", children: JSON.stringify(itemList) }],
    };
  },
});

function DealsPage() {
  const { deals, topDeal } = Route.useLoaderData();
  const search = Route.useSearch();
  const [categoryNav, setCategoryNav] = useState<{ slug: string; label: string; depth: number }[]>([
    { slug: "all", label: "All deals", depth: 0 },
  ]);

  useEffect(() => {
    void (async () => {
      const { supabase } = await import("@/integrations/supabase/client");
      const { data } = await supabase.from("categories").select("id, slug, name, parent_id").order("sort_order").order("name");
      if (!data) return;
      const list = data.map((c) => ({ id: c.id, slug: c.slug, name: c.name, parent_id: (c.parent_id ?? null) as string | null }));
      const parents = list.filter((c) => !c.parent_id);
      const ordered: { slug: string; label: string; depth: number }[] = [{ slug: "all", label: "All deals", depth: 0 }];
      for (const p of parents) {
        ordered.push({ slug: p.slug, label: p.name, depth: 0 });
        list.filter((c) => c.parent_id === p.id).forEach((c) => ordered.push({ slug: c.slug, label: c.name, depth: 1 }));
      }
      setCategoryNav(ordered);
    })();
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-primary">
            <Flame className="h-4 w-4" />
            Today&apos;s deals
          </div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
            Biggest price drops in Ghana
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {deals.length} {deals.length === 1 ? "deal" : "deals"} sorted by discount vs. 30-day average.
          </p>
        </div>
      </div>

      {/* Sticky category nav */}
      <div className="sticky top-14 z-20 -mx-4 mt-6 border-b border-border bg-background/85 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {categoryNav.map(({ slug, label, depth }) => {
            const active = search.category === slug;
            return (
              <Link
                key={slug}
                to="/deals"
                search={{ category: slug }}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm capitalize transition-colors",
                  depth > 0 && "text-xs",
                  active
                    ? "border-primary/40 bg-primary/15 text-primary"
                    : "border-border bg-surface text-muted-foreground hover:bg-accent hover:text-foreground"
                )}
              >
                {depth === 0 ? <Layers className="h-3.5 w-3.5" /> : <span className="text-muted-foreground">↳</span>}
                {label}
              </Link>
            );
          })}
        </div>
      </div>

      {/* Top deal hero */}
      {topDeal ? (
        <Card className="mt-6 overflow-hidden border-primary/30 bg-gradient-to-br from-primary/10 via-surface to-surface p-0">
          <div className="grid gap-4 sm:grid-cols-[200px_1fr] md:grid-cols-[280px_1fr]">
            <Link to="/product/$slug" params={{ slug: topDeal.slug }} className="block">
              <div className="aspect-square h-full w-full overflow-hidden bg-surface-elevated">
                {topDeal.image_url ? (
                  <img
                    src={topDeal.image_url}
                    alt={topDeal.name}
                    className="h-full w-full object-cover"
                    loading="eager"
                  />
                ) : null}
              </div>
            </Link>
            <div className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
                  <Flame className="h-3.5 w-3.5" /> Top deal right now
                </div>
                <Link to="/product/$slug" params={{ slug: topDeal.slug }}>
                  <h2 className="mt-2 text-xl font-semibold leading-tight hover:text-primary sm:text-2xl">
                    {topDeal.name}
                  </h2>
                </Link>
                <div className="mt-3 flex flex-wrap items-baseline gap-3">
                  <span className="text-3xl font-bold tabular-nums">{formatGHS(topDeal.best_price ?? 0)}</span>
                  <span className="tabular-nums text-sm text-muted-foreground line-through">
                    {formatGHS(topDeal.avg_30d ?? 0)}
                  </span>
                  <span className="rounded-md bg-primary/20 px-2 py-1 text-xs font-semibold text-primary">
                    −{formatPercent(topDeal.discount_pct ?? 0)}
                  </span>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  Save <span className="font-semibold text-success">{formatGHS(topDeal.savings)}</span>
                  {topDeal.vendor_name ? <> at <span className="text-foreground">{topDeal.vendor_name}</span></> : null}
                </p>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button asChild>
                  <Link to="/product/$slug" params={{ slug: topDeal.slug }}>View deal</Link>
                </Button>
                <WhatsAppShareDeal deal={topDeal} />
              </div>
            </div>
          </div>
        </Card>
      ) : null}

      {/* Deals grid */}
      <section className="mt-8">
        {deals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-surface/30 p-12 text-center">
            <Flame className="mx-auto h-8 w-8 text-muted-foreground" />
            <h2 className="mt-3 font-semibold">No deals in this category yet</h2>
            <p className="mt-1 text-sm text-muted-foreground">Check back soon — prices update daily.</p>
            <div className="mt-4">
              <Link to="/deals" search={{ category: "all" }} className="text-sm text-primary hover:underline">
                See all deals
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {deals.map((d: DealRow) => (
              <div key={d.product_id} className="flex flex-col gap-2">
                <ProductCard p={d} />
                <WhatsAppShareDeal deal={d} compact />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

// Client-only WhatsApp share to avoid SSR/CSR mismatch with window.location
function WhatsAppShareDeal({ deal, compact }: { deal: DealRow; compact?: boolean }) {
  const [href, setHref] = useState<string>("#");
  useEffect(() => {
    const origin = window.location.origin;
    const url = `${origin}/product/${deal.slug}`;
    const text = `🔥 ${deal.name} just dropped to ${formatGHS(deal.best_price ?? 0)} (−${formatPercent(
      deal.discount_pct ?? 0
    )}) on PriceWise GH:\n${url}`;
    setHref(`https://wa.me/?text=${encodeURIComponent(text)}`);
  }, [deal.slug, deal.name, deal.best_price, deal.discount_pct]);

  if (compact) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center justify-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <Share2 className="h-3 w-3" />
        Share
      </a>
    );
  }

  return (
    <Button asChild variant="outline">
      <a href={href} target="_blank" rel="noopener noreferrer">
        <Share2 className="mr-2 h-4 w-4" />
        Share on WhatsApp
      </a>
    </Button>
  );
}
