import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowLeft, ExternalLink, Share2, Sparkles, TrendingDown, TrendingUp, Store, Clock, ShieldCheck, Bell } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine } from "recharts";
import { createServerClient } from "@/integrations/supabase/client.server";
import { supabase } from "@/integrations/supabase/client";
import { formatGHS, formatPercent } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

type VendorOffer = {
  vendor_id: string;
  vendor_name: string;
  vendor_slug: string;
  vendor_location: string;
  trust_score: number;
  price_ghs: number;
  product_url: string;
  in_stock: boolean;
  last_updated: string;
};

type ProductDetail = {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: string;
  description: string | null;
  image_url: string | null;
  specs: Record<string, unknown>;
  offers: VendorOffer[];
  history: { date: string; price: number }[];
  deal: {
    label: "great_deal" | "fair" | "overpriced";
    discount_pct: number;
    avg_30d: number;
    current_best_price: number;
    best_vendor_id: string | null;
  } | null;
};

const getProductDetail = createServerFn({ method: "GET" })
  .inputValidator((slug: unknown) => {
    if (typeof slug !== "string" || !slug) throw new Error("slug required");
    return slug;
  })
  .handler(async ({ data: slug }): Promise<ProductDetail | null> => {
    const sb = createServerClient();
    const { data: product } = await sb
      .from("products")
      .select("*")
      .eq("slug", slug)
      .maybeSingle();
    if (!product) return null;

    const [{ data: prices }, { data: history }, { data: deal }] = await Promise.all([
      sb
        .from("prices")
        .select("vendor_id, price_ghs, product_url, in_stock, last_updated, vendors(id, name, slug, location, trust_score)")
        .eq("product_id", product.id)
        .order("price_ghs", { ascending: true }),
      sb
        .from("price_history")
        .select("price_ghs, recorded_at")
        .eq("product_id", product.id)
        .gte("recorded_at", new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())
        .order("recorded_at", { ascending: true }),
      sb.from("deal_scores").select("*").eq("product_id", product.id).maybeSingle(),
    ]);

    // Aggregate price history by day (min across vendors)
    const byDay = new Map<string, number>();
    (history ?? []).forEach((h) => {
      const day = new Date(h.recorded_at).toISOString().slice(0, 10);
      const price = Number(h.price_ghs);
      const cur = byDay.get(day);
      if (cur === undefined || price < cur) byDay.set(day, price);
    });
    const historySeries = Array.from(byDay.entries())
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([date, price]) => ({ date, price }));

    const offers: VendorOffer[] = (prices ?? [])
      .filter((p) => p.vendors)
      .map((p) => ({
        vendor_id: p.vendor_id,
        vendor_name: (p.vendors as { name: string }).name,
        vendor_slug: (p.vendors as { slug: string }).slug,
        vendor_location: (p.vendors as { location: string }).location,
        trust_score: (p.vendors as { trust_score: number }).trust_score,
        price_ghs: Number(p.price_ghs),
        product_url: p.product_url,
        in_stock: p.in_stock,
        last_updated: p.last_updated,
      }));

    return {
      id: product.id,
      slug: product.slug,
      name: product.name,
      brand: product.brand,
      category: product.category,
      description: product.description,
      image_url: product.image_url,
      specs: (product.specs as Record<string, unknown>) ?? {},
      offers,
      history: historySeries,
      deal: deal
        ? {
            label: deal.label,
            discount_pct: Number(deal.discount_pct),
            avg_30d: Number(deal.avg_30d),
            current_best_price: Number(deal.current_best_price),
            best_vendor_id: deal.best_vendor_id,
          }
        : null,
    };
  });

const productQueryOptions = (slug: string) => ({
  queryKey: ["product", slug],
  queryFn: () => getProductDetail({ data: slug }),
});

export const Route = createFileRoute("/product/$slug")({
  component: ProductPage,
  loader: async ({ params, context: { queryClient } }) => {
    const data = await queryClient.ensureQueryData(productQueryOptions(params.slug));
    if (!data) throw notFound();
    return data;
  },
  head: ({ loaderData }) => {
    const p = loaderData;
    if (!p) return { meta: [{ title: "Product not found — PriceWise GH" }] };
    const best = p.offers[0]?.price_ghs;
    const title = best
      ? `${p.name} price in Ghana — from ${formatGHS(best)} | PriceWise GH`
      : `${p.name} — PriceWise GH`;
    const description = `Compare ${p.name} prices across ${p.offers.length} Ghanaian vendors. ${p.deal ? `Best deal: ${formatPercent(p.deal.discount_pct)} below 30-day average.` : "Track price changes and find the best deal."}`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        ...(p.image_url ? [{ property: "og:image", content: p.image_url }, { name: "twitter:image", content: p.image_url }] : []),
      ],
    };
  },
  notFoundComponent: () => (
    <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
      <h1 className="text-3xl font-semibold">Product not found</h1>
      <p className="mt-2 text-muted-foreground">We couldn&apos;t find that product. It may have been removed.</p>
      <Link to="/" className="mt-6 inline-flex items-center gap-2 text-sm text-primary hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to home
      </Link>
    </div>
  ),
  errorComponent: ({ error }) => (
    <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="mt-2 text-sm text-muted-foreground">{error.message}</p>
    </div>
  ),
});

function ProductPage() {
  const { slug } = Route.useParams();
  const { data: product } = useSuspenseQuery(productQueryOptions(slug));
  if (!product) return null;

  const bestOffer = product.offers[0];
  const priciestOffer = product.offers[product.offers.length - 1];
  const spread =
    bestOffer && priciestOffer && priciestOffer.price_ghs > bestOffer.price_ghs
      ? priciestOffer.price_ghs - bestOffer.price_ghs
      : 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10">
      {/* Breadcrumb */}
      <nav className="mb-6 flex items-center gap-2 text-xs text-muted-foreground">
        <Link to="/" className="hover:text-foreground">Home</Link>
        <span>/</span>
        <Link to="/category/$slug" params={{ slug: product.category }} className="capitalize hover:text-foreground">
          {product.category}
        </Link>
        <span>/</span>
        <span className="truncate text-foreground">{product.name}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[5fr_7fr]">
        {/* Image + identity */}
        <div>
          <div className="overflow-hidden rounded-2xl border border-border bg-surface">
            <div className="aspect-square w-full">
              {product.image_url ? (
                <img
                  src={product.image_url}
                  alt={product.name}
                  className="h-full w-full object-cover"
                  loading="eager"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                  No image
                </div>
              )}
            </div>
          </div>
        </div>

        <div>
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
            <span>{product.brand}</span>
            <span>·</span>
            <span className="capitalize">{product.category}</span>
          </div>
          <h1 className="mt-2 text-3xl font-semibold leading-tight sm:text-4xl">{product.name}</h1>
          {product.description ? (
            <p className="mt-3 text-sm text-muted-foreground">{product.description}</p>
          ) : null}

          {/* Best deal hero */}
          {bestOffer ? (
            <Card className="mt-6 border-primary/30 bg-gradient-to-br from-primary/10 via-surface to-surface p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-primary" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                      Best price today
                    </span>
                    {product.deal ? <DealBadge label={product.deal.label} /> : null}
                  </div>
                  <div className="mt-2 flex items-baseline gap-3">
                    <span className="text-4xl font-bold tabular-nums">{formatGHS(bestOffer.price_ghs)}</span>
                    {product.deal && product.deal.discount_pct > 0 ? (
                      <span className="inline-flex items-center gap-1 text-sm font-medium text-success">
                        <TrendingDown className="h-4 w-4" />
                        {formatPercent(product.deal.discount_pct)} below 30-day avg
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1 text-sm text-muted-foreground">
                    at <span className="font-medium text-foreground">{bestOffer.vendor_name}</span> · {bestOffer.vendor_location}
                  </div>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap gap-3">
                <Button asChild size="lg" className="flex-1 sm:flex-none">
                  <a
                    href={bestOffer.product_url}
                    target="_blank"
                    rel="noopener noreferrer sponsored"
                    onClick={() => trackClick(product.id, bestOffer.vendor_id)}
                  >
                    Buy at {bestOffer.vendor_name}
                    <ExternalLink className="ml-2 h-4 w-4" />
                  </a>
                </Button>
                <WhatsAppShareButton product={product} bestPrice={bestOffer.price_ghs} />
                <Button asChild variant="outline" size="lg">
                  <Link to="/alerts">
                    <Bell className="mr-2 h-4 w-4" />
                    Price alert
                  </Link>
                </Button>
              </div>

              {spread > 0 ? (
                <p className="mt-4 text-xs text-muted-foreground">
                  You save up to <span className="font-semibold text-success">{formatGHS(spread)}</span> versus the
                  highest-priced vendor.
                </p>
              ) : null}
            </Card>
          ) : (
            <Card className="mt-6 p-5 text-sm text-muted-foreground">
              No vendor offers available for this product yet.
            </Card>
          )}
        </div>
      </div>

      {/* Vendor comparison table */}
      <section className="mt-12">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <h2 className="text-xl font-semibold">Vendor comparison</h2>
            <p className="text-sm text-muted-foreground">
              {product.offers.length} {product.offers.length === 1 ? "vendor" : "vendors"} · sorted by price
            </p>
          </div>
        </div>
        <Card className="overflow-hidden p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-surface/60">
                <TableHead className="w-[40%]">Vendor</TableHead>
                <TableHead>Price</TableHead>
                <TableHead className="hidden sm:table-cell">Trust</TableHead>
                <TableHead className="hidden md:table-cell">Updated</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {product.offers.map((offer, idx) => {
                const isBest = idx === 0;
                return (
                  <TableRow
                    key={offer.vendor_id}
                    className={cn(isBest && "bg-primary/5 hover:bg-primary/10")}
                  >
                    <TableCell className="py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-md border border-border bg-surface">
                          <Store className="h-5 w-5 text-muted-foreground" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{offer.vendor_name}</span>
                            {isBest ? (
                              <Badge className="bg-primary/20 text-primary hover:bg-primary/20">
                                Best Deal
                              </Badge>
                            ) : null}
                            {!offer.in_stock ? (
                              <Badge variant="outline" className="text-muted-foreground">
                                Out of stock
                              </Badge>
                            ) : null}
                          </div>
                          <div className="text-xs text-muted-foreground">{offer.vendor_location}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="font-semibold tabular-nums">{formatGHS(offer.price_ghs)}</div>
                      {!isBest && bestOffer ? (
                        <div className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <TrendingUp className="h-3 w-3" />
                          +{formatGHS(offer.price_ghs - bestOffer.price_ghs)}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <div className="inline-flex items-center gap-1 text-sm">
                        <ShieldCheck className="h-3.5 w-3.5 text-muted-foreground" />
                        <span className="tabular-nums">{offer.trust_score}</span>
                      </div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <div className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <Clock className="h-3 w-3" />
                        {timeAgo(offer.last_updated)}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        asChild
                        variant={isBest ? "default" : "outline"}
                        size="sm"
                        disabled={!offer.in_stock}
                      >
                        <a
                          href={offer.product_url}
                          target="_blank"
                          rel="noopener noreferrer sponsored"
                          onClick={() => trackClick(product.id, offer.vendor_id)}
                        >
                          Visit
                          <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                        </a>
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
              {product.offers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                    No vendor listings yet.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </Card>
      </section>

      {/* Price history chart */}
      <section className="mt-12">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <h2 className="text-xl font-semibold">30-day price history</h2>
            <p className="text-sm text-muted-foreground">Lowest price across all tracked vendors</p>
          </div>
          {product.deal ? (
            <div className="text-right text-xs text-muted-foreground">
              <div>30-day average</div>
              <div className="text-sm font-semibold tabular-nums text-foreground">
                {formatGHS(product.deal.avg_30d)}
              </div>
            </div>
          ) : null}
        </div>
        <Card className="p-4 sm:p-6">
          {product.history.length > 1 ? (
            <PriceHistoryChart data={product.history} avg={product.deal?.avg_30d} />
          ) : (
            <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
              Not enough price history yet — check back soon.
            </div>
          )}
        </Card>
      </section>

      {/* Specs */}
      {Object.keys(product.specs).length > 0 ? (
        <section className="mt-12">
          <h2 className="mb-4 text-xl font-semibold">Specifications</h2>
          <Card className="overflow-hidden p-0">
            <dl className="divide-y divide-border">
              {Object.entries(product.specs).map(([k, v]) => (
                <div key={k} className="grid grid-cols-3 gap-4 px-5 py-3 text-sm">
                  <dt className="capitalize text-muted-foreground">{k.replace(/_/g, " ")}</dt>
                  <dd className="col-span-2 font-medium">{String(v)}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </section>
      ) : null}
    </div>
  );
}

function DealBadge({ label }: { label: "great_deal" | "fair" | "overpriced" }) {
  if (label === "great_deal") {
    return <Badge className="bg-success/20 text-success hover:bg-success/20">Great deal</Badge>;
  }
  if (label === "overpriced") {
    return <Badge variant="outline" className="border-destructive/40 text-destructive">Overpriced</Badge>;
  }
  return <Badge variant="outline">Fair price</Badge>;
}

function PriceHistoryChart({ data, avg }: { data: { date: string; price: number }[]; avg?: number }) {
  const formatted = data.map((d) => ({
    ...d,
    label: new Date(d.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
  }));
  return (
    <div className="h-64 w-full sm:h-80">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={formatted} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="priceLine" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
              <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
          <XAxis
            dataKey="label"
            stroke="hsl(var(--muted-foreground))"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            minTickGap={20}
          />
          <YAxis
            stroke="hsl(var(--muted-foreground))"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) => `₵${Math.round(Number(v) / 1000)}k`}
            width={48}
          />
          <Tooltip
            contentStyle={{
              background: "hsl(var(--surface))",
              border: "1px solid hsl(var(--border))",
              borderRadius: "8px",
              fontSize: "12px",
            }}
            formatter={(value: number) => [formatGHS(value), "Lowest price"]}
            labelStyle={{ color: "hsl(var(--muted-foreground))" }}
          />
          {avg ? (
            <ReferenceLine
              y={avg}
              stroke="hsl(var(--muted-foreground))"
              strokeDasharray="4 4"
              label={{ value: "30d avg", position: "right", fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
            />
          ) : null}
          <Line
            type="monotone"
            dataKey="price"
            stroke="hsl(var(--primary))"
            strokeWidth={2.5}
            dot={false}
            activeDot={{ r: 5 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function WhatsAppShareButton({ product, bestPrice }: { product: ProductDetail; bestPrice: number }) {
  const [shareUrl, setShareUrl] = useState<string>("");
  const buildHref = () => {
    const url = typeof window !== "undefined" ? window.location.href : `https://pricewise.gh/product/${product.slug}`;
    const text = `Check out ${product.name} from ${formatGHS(bestPrice)} on PriceWise GH — compare all Ghanaian vendors:\n${url}`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  };
  return (
    <Button
      asChild
      variant="outline"
      size="lg"
      onMouseEnter={() => setShareUrl(buildHref())}
      onFocus={() => setShareUrl(buildHref())}
    >
      <a
        href={shareUrl || buildHref()}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => setShareUrl(buildHref())}
      >
        <Share2 className="mr-2 h-4 w-4" />
        Share on WhatsApp
      </a>
    </Button>
  );
}

function trackClick(productId: string, vendorId: string) {
  // Fire-and-forget click tracking
  void supabase.from("click_events").insert({ product_id: productId, vendor_id: vendorId });
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}
