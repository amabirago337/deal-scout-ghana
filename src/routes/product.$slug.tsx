import { catalogPageHeaders } from "@/lib/catalog-cache";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ExternalLink, Share2, Sparkles, TrendingDown, TrendingUp, Store, Clock, ShieldCheck, Bell, Trash2, BellOff } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine } from "recharts";
import { z } from "zod";
import { supabasePublic } from "@/integrations/supabase/public.server";
import { supabase } from "@/integrations/supabase/client";
import { formatGHS, formatPercent } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { User } from "@supabase/supabase-js";
import { normalizeAxes, variantMatches, variantLabel, type Axis, type Variant } from "@/lib/variants";

type VendorOffer = {
  id: string;
  vendor_id: string;
  vendor_name: string;
  vendor_slug: string;
  vendor_location: string;
  trust_score: number;
  affiliate_tag: string | null;
  price_ghs: number;
  product_url: string;
  in_stock: boolean;
  last_updated: string;
  variant_id: string | null;
};


type DealInfo = {
  label: "great_deal" | "fair" | "overpriced";
  discount_pct: number;
  avg_30d: number;
  current_best_price: number;
  best_vendor_id: string | null;
};

type ProductDetail = {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: string;
  description: string | null;
  image_url: string | null;
  specs: Record<string, string>;
  attribute_axes: Axis[];
  variants: Variant[];
  offers: VendorOffer[];
  history: { date: string; price: number; variant_id: string | null }[];
  deal: DealInfo | null;
};

const getProductDetail = createServerFn({ method: "GET" })
  .validator((slug: unknown) => {
    if (typeof slug !== "string" || !slug) throw new Error("slug required");
    return slug;
  })
  .handler(async ({ data: slug }) => {
    const sb = supabasePublic;
    const { data: product } = await sb
      .from("products")
      .select("*")
      .eq("slug", slug)
      .maybeSingle();
    if (!product) return null;

    // The `variants` table was added in a later migration; types may lag.
    const sbAny = sb as unknown as { from: (t: string) => any };
    const [pricesRes, historyRes, dealRes, variantsRes] = await Promise.all([
      sb
        .from("prices")
        .select("id, vendor_id, variant_id, price_ghs, product_url, in_stock, last_updated, vendors(id, name, slug, location, trust_score, affiliate_tag)")
        .eq("product_id", product.id)
        .order("price_ghs", { ascending: true }),
      sb
        .from("price_history")
        .select("price_ghs, recorded_at, variant_id")
        .eq("product_id", product.id)
        .gte("recorded_at", new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())
        .order("recorded_at", { ascending: true }),
      sb.from("deal_scores").select("*").eq("product_id", product.id).maybeSingle(),
      sbAny.from("variants").select("id, product_id, sku, attributes, image_url, is_default").eq("product_id", product.id),
    ]);

    type HistoryRow = { price_ghs: number | string; recorded_at: string; variant_id: string | null };
    const historySeries: { date: string; price: number; variant_id: string | null }[] = [];
    {
      // Index by (variant_id, day) so the client can scope the chart to a variant.
      const byKey = new Map<string, number>();
      ((historyRes.data ?? []) as HistoryRow[]).forEach((h) => {
        const day = new Date(h.recorded_at).toISOString().slice(0, 10);
        const key = `${h.variant_id ?? "_"}::${day}`;
        const price = Number(h.price_ghs);
        const cur = byKey.get(key);
        if (cur === undefined || price < cur) byKey.set(key, price);
      });
      for (const [key, price] of byKey.entries()) {
        const [vid, date] = key.split("::");
        historySeries.push({ date, price, variant_id: vid === "_" ? null : vid });
      }
      historySeries.sort((a, b) => (a.date < b.date ? -1 : 1));
    }

    type PriceRow = {
      id: string;
      vendor_id: string;
      variant_id: string | null;
      price_ghs: number | string;
      product_url: string;
      in_stock: boolean;
      last_updated: string;
      vendors: { id: string; name: string; slug: string; location: string; trust_score: number; affiliate_tag: string | null } | null;
    };

    const offers: VendorOffer[] = ((pricesRes.data ?? []) as PriceRow[])
      .filter((p) => p.vendors)
      .map((p) => ({
        id: p.id,
        vendor_id: p.vendor_id,
        vendor_name: p.vendors!.name,
        vendor_slug: p.vendors!.slug,
        vendor_location: p.vendors!.location,
        trust_score: p.vendors!.trust_score,
        affiliate_tag: p.vendors!.affiliate_tag,
        price_ghs: Number(p.price_ghs),
        product_url: p.product_url,
        in_stock: p.in_stock,
        last_updated: p.last_updated,
        variant_id: p.variant_id ?? null,
      }));

    const deal: DealInfo | null = dealRes.data
      ? {
          label: dealRes.data.label,
          discount_pct: Number(dealRes.data.discount_pct),
          avg_30d: Number(dealRes.data.avg_30d),
          current_best_price: Number(dealRes.data.current_best_price),
          best_vendor_id: dealRes.data.best_vendor_id,
        }
      : null;

    const productAny = product as unknown as { attribute_axes?: unknown };
    const result: ProductDetail = {
      id: product.id,
      slug: product.slug,
      name: product.name,
      brand: product.brand,
      category: product.category,
      description: product.description,
      image_url: product.image_url,
      specs: Object.fromEntries(
        Object.entries((product.specs as Record<string, unknown>) ?? {}).map(([k, v]) => [k, String(v)])
      ),
      attribute_axes: normalizeAxes(productAny.attribute_axes),
      variants: ((variantsRes.data ?? []) as Variant[]).map((v) => ({
        ...v,
        attributes: (v.attributes ?? {}) as Record<string, string>,
      })),
      offers,
      history: historySeries,
      deal,
    };
    return result;
  });

const productSearchSchema = z.object({
  attrs: z.record(z.string(), z.string()).catch({}).default({}),
});

export const Route = createFileRoute("/product/$slug")({
  headers: catalogPageHeaders,
  staleTime: 30_000,
  preloadStaleTime: 30_000,
  component: ProductPage,
  validateSearch: productSearchSchema,
  loader: async ({ params }) => {
    const data = await getProductDetail({ data: params.slug });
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
    const description = `Compare ${p.name} prices across ${new Set(p.offers.map((offer) => offer.vendor_id)).size} Ghanaian vendors. ${p.deal ? `Best deal: ${formatPercent(p.deal.discount_pct)} below 30-day average.` : "Track price changes and find the best deal."}`;

    // Build schema.org Product JSON-LD
    const offers = p.offers.map((o) => ({
      "@type": "Offer",
      price: o.price_ghs,
      priceCurrency: "GHS",
      availability: o.in_stock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      url: o.product_url,
      seller: { "@type": "Organization", name: o.vendor_name },
    }));
    const jsonLd = {
      "@context": "https://schema.org",
      "@type": "Product",
      name: p.name,
      brand: { "@type": "Brand", name: p.brand },
      category: p.category,
      ...(p.image_url ? { image: p.image_url } : {}),
      ...(p.description ? { description: p.description } : {}),
      ...(offers.length > 0 && best
        ? {
            offers: {
              "@type": "AggregateOffer",
              priceCurrency: "GHS",
              lowPrice: best,
              highPrice: p.offers[p.offers.length - 1]?.price_ghs ?? best,
              offerCount: offers.length,
              offers,
            },
          }
        : {}),
    };

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "product" },
        ...(p.image_url ? [{ property: "og:image", content: p.image_url }, { name: "twitter:image", content: p.image_url }] : []),
      ],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify(jsonLd),
        },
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
      <p className="mt-2 text-sm text-muted-foreground">{error instanceof Error ? error.message : String(error)}</p>
    </div>
  ),
});

function ProductPage() {
  const product = Route.useLoaderData() as ProductDetail;
  const searchParams = Route.useSearch();
  const navigate = Route.useNavigate();
  const attrs = (searchParams.attrs ?? {}) as Record<string, string>;

  const variantsById = new Map(product.variants.map((variant) => [variant.id, variant]));
  const availableIds = new Set(product.offers.filter((offer) => offer.in_stock).map((offer) => offer.variant_id));
  const availableVariants = product.variants.filter((variant) => availableIds.has(variant.id));
  const hasFilters = Object.values(attrs).some(Boolean);
  const scopedOffers = product.offers.filter((offer) => {
    if (!hasFilters) return true;
    const variant = offer.variant_id ? variantsById.get(offer.variant_id) : undefined;
    return variant ? variantMatches(variant, attrs) : false;
  });
  const vendorCount = new Set(scopedOffers.map((offer) => offer.vendor_id)).size;
  const bestOffer = scopedOffers.find((offer) => offer.in_stock) ?? scopedOffers[0];
  const selectedVariant = bestOffer?.variant_id ? variantsById.get(bestOffer.variant_id) : undefined;
  const priciestOffer = scopedOffers.filter((offer) => offer.in_stock && offer.variant_id === bestOffer?.variant_id).at(-1);
  const spread =
    bestOffer && priciestOffer && priciestOffer.price_ghs > bestOffer.price_ghs
      ? priciestOffer.price_ghs - bestOffer.price_ghs
      : 0;

  const scopedHistory = useMemo(() => {
    if (!selectedVariant) return product.history.filter((h: { variant_id: string | null }) => h.variant_id === null);
    return product.history.filter((h: { variant_id: string | null }) => h.variant_id === selectedVariant.id);
  }, [product.history, selectedVariant]);

  const heroImage = selectedVariant?.image_url ?? product.image_url;

  const setAttr = (slug: string, value: string) => {
    let next = { ...attrs };
    if (value) next[slug] = value;
    else delete next[slug];
    if (value && !availableVariants.some((variant) => variantMatches(variant, next))) {
      next = { [slug]: value };
    }
    navigate({
      search: (prev: { attrs?: Record<string, string> }) => ({ ...prev, attrs: next }),
      replace: true,
    });
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10">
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
        <div>
          <div className="overflow-hidden rounded-2xl border border-border bg-surface">
            <div className="aspect-square w-full">
              {heroImage ? (
                <img
                  src={heroImage}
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

          {availableVariants.length > 0 ? (
            <VariantPicker
              axes={product.attribute_axes}
              variants={availableVariants}
              filters={attrs}
              onPick={setAttr}
            />
          ) : null}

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
                  <div className="mt-2 flex flex-wrap items-baseline gap-3">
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
                    href={buildAffiliateUrl(bestOffer)}
                    target="_blank"
                    rel="noopener noreferrer sponsored"
                    onClick={(e) => trackClick(e, product.id, bestOffer.vendor_id)}
                  >
                    Buy at {bestOffer.vendor_name}
                    <ExternalLink className="ml-2 h-4 w-4" />
                  </a>
                </Button>
                <WhatsAppShareButton product={product} bestOffer={bestOffer} />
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

          {bestOffer ? (
            <PriceAlertSection
              productId={product.id}
              productName={product.name}
              bestPrice={bestOffer.price_ghs}
              variantId={selectedVariant?.id ?? null}
              variantLabel={selectedVariant ? Object.values(selectedVariant.attributes ?? {}).join(" · ") : null}
            />
          ) : null}

          {product.variants.length > 1 ? (
            <div className="mt-4">
              <Button variant="outline" size="sm" asChild>
                <Link
                  to="/compare"
                  search={{ product: product.slug, v: selectedVariant ? selectedVariant.id : "" }}
                >
                  Compare variants side-by-side
                </Link>
              </Button>
            </div>
          ) : null}
        </div>
      </div>

      <section className="mt-12">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <h2 className="text-xl font-semibold">Vendor comparison</h2>
            <p className="text-sm text-muted-foreground">
              {vendorCount} {vendorCount === 1 ? "vendor" : "vendors"} · {scopedOffers.length} {scopedOffers.length === 1 ? "offer" : "offers"} · sorted by price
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
              {scopedOffers.map((offer: VendorOffer) => {
                const isBest = offer.in_stock && offer.id === bestOffer?.id;
                const variant = offer.variant_id ? variantsById.get(offer.variant_id) : undefined;
                return (
                  <TableRow
                    key={offer.id}
                    className={cn(
                      isBest && "bg-primary/5 hover:bg-primary/10",
                      !offer.in_stock && "opacity-60"
                    )}
                  >
                    <TableCell className="py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-md border border-border bg-surface">
                          <Store className="h-5 w-5 text-muted-foreground" />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">{offer.vendor_name}</span>
                            {isBest ? (
                              <Badge className="bg-primary/20 text-primary hover:bg-primary/20">
                                Best Deal
                              </Badge>
                            ) : null}
                            {!offer.in_stock ? (
                              <Badge
                                variant="outline"
                                className="border-destructive/40 text-destructive"
                              >
                                Out of stock
                              </Badge>
                            ) : null}
                          </div>
                          <div className="text-xs text-muted-foreground">{offer.vendor_location}</div>
                          {variant ? (
                            <div className="text-xs text-muted-foreground">{variantLabel(variant.attributes, product.attribute_axes)}</div>
                          ) : null}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div
                        className={cn(
                          "font-semibold tabular-nums",
                          !offer.in_stock && "line-through text-muted-foreground"
                        )}
                      >
                        {formatGHS(offer.price_ghs)}
                      </div>
                      {!isBest && bestOffer && offer.variant_id === bestOffer.variant_id && offer.price_ghs > bestOffer.price_ghs ? (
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
                      <TimeAgo iso={offer.last_updated} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        asChild={offer.in_stock}
                        variant={isBest ? "default" : "outline"}
                        size="sm"
                        disabled={!offer.in_stock}
                      >
                        {offer.in_stock ? (
                          <a
                            href={buildAffiliateUrl(offer)}
                            target="_blank"
                            rel="noopener noreferrer sponsored"
                            onClick={(e) => trackClick(e, product.id, offer.vendor_id)}
                          >
                            Visit
                            <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                          </a>
                        ) : (
                          <span>Unavailable</span>
                        )}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
              {scopedOffers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                    No offers match these filters.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </Card>
      </section>

      <section className="mt-12">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <h2 className="text-xl font-semibold">30-day price history</h2>
            <p className="text-sm text-muted-foreground">{selectedVariant ? variantLabel(selectedVariant.attributes, product.attribute_axes) : "Lowest price across all tracked vendors"}</p>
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
          {scopedHistory.length > 1 ? (
            <PriceHistoryChart data={scopedHistory.map((h) => ({ date: h.date, price: h.price }))} avg={product.deal?.avg_30d} />
          ) : (
            <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
              Not enough price history yet — check back soon.
            </div>
          )}
        </Card>
      </section>

      <section className="mt-12">
        <h2 className="mb-4 text-xl font-semibold">Specifications</h2>
        <Card className="overflow-hidden p-0">
          {Object.keys(product.specs).length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow className="bg-surface/60">
                  <TableHead className="w-[40%]">Spec</TableHead>
                  <TableHead>Value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {Object.entries(product.specs).map(([k, v]) => (
                  <TableRow key={k}>
                    <TableCell className="capitalize text-muted-foreground">{k.replace(/_/g, " ")}</TableCell>
                    <TableCell className="font-medium">{String(v)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="px-6 py-10 text-center text-sm text-muted-foreground">
              No specifications listed for this product yet.
            </div>
          )}
        </Card>
      </section>
    </div>
  );
}

const AXIS_LABEL_FALLBACK: Record<string, string> = {
  condition: "Condition",
  storage: "Storage",
  color: "Color",
  size: "Size",
};

function VariantPicker({
  axes,
  variants,
  filters,
  onPick,
}: {
  axes: Axis[];
  variants: Variant[];
  filters: Record<string, string>;
  onPick: (slug: string, value: string) => void;
}) {
  const valuesByAxis = new Map<string, Set<string>>();
  for (const variant of variants) {
    for (const [slug, value] of Object.entries(variant.attributes)) {
      if (!value) continue;
      const values = valuesByAxis.get(slug) ?? new Set<string>();
      values.add(value);
      valuesByAxis.set(slug, values);
    }
  }
  const configured = new Map(axes.map((axis) => [axis.slug, axis]));
  const effectiveAxes = [...new Set([...configured.keys(), ...valuesByAxis.keys()])]
    .flatMap((slug) => {
      const values = valuesByAxis.get(slug);
      const axis = configured.get(slug);
      if (!values?.size || (!axis && axes.length > 0 && values.size === 1)) return [];
      const ordered = (axis?.values ?? []).filter((value) => values.has(value));
      return [{
        slug,
        name: axis?.name ?? AXIS_LABEL_FALLBACK[slug] ?? slug,
        values: [...ordered, ...[...values].filter((value) => !ordered.includes(value))],
      }];
    });

  if (effectiveAxes.length === 0) return null;

  return (
    <div className="mt-5 space-y-3 rounded-xl border border-border bg-surface/60 p-4">
      {effectiveAxes.map((axis) => (
        <div key={axis.slug}>
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {axis.name}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["", ...axis.values].map((value) => {
              const active = (filters[axis.slug] ?? "") === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onPick(axis.slug, value)}
                  className={cn(
                    "rounded-md border px-3 py-1 text-xs font-medium transition-colors",
                    active
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border bg-surface hover:border-primary/40 hover:text-foreground"
                  )}
                >
                  {value || "Any"}
                </button>
              );
            })}
          </div>
        </div>
      ))}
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
        <LineChart data={formatted} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="label"
            stroke="var(--muted-foreground)"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            minTickGap={20}
          />
          <YAxis
            stroke="var(--muted-foreground)"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) => `₵${Math.round(Number(v) / 1000)}k`}
            width={48}
          />
          <Tooltip
            contentStyle={{
              background: "var(--surface-elevated)",
              border: "1px solid var(--border)",
              borderRadius: "8px",
              fontSize: "12px",
              color: "var(--foreground)",
            }}
            formatter={(value) => [formatGHS(Number(value)), "Lowest price"]}
            labelStyle={{ color: "var(--muted-foreground)" }}
            cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
          />
          {avg ? (
            <ReferenceLine
              y={avg}
              stroke="var(--muted-foreground)"
              strokeDasharray="4 4"
              label={{ value: "30d avg", position: "right", fontSize: 10, fill: "var(--muted-foreground)" }}
            />
          ) : null}
          <Line
            type="monotone"
            dataKey="price"
            stroke="var(--primary)"
            strokeWidth={2.5}
            dot={false}
            activeDot={{ r: 5, fill: "var(--primary)" }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function WhatsAppShareButton({
  product,
  bestOffer,
}: {
  product: ProductDetail;
  bestOffer: VendorOffer;
}) {
  // Build the share URL on the client to avoid SSR/CSR hydration mismatches
  // (server doesn't know window.location). Until mount we render a disabled-feel link.
  const [href, setHref] = useState<string>("#");
  useEffect(() => {
    const url = window.location.href.split("?")[0]; // strip tracking params for clean shares
    const lines = [
      `🛒 *${product.name}*`,
      `💰 Best price: *${formatGHS(bestOffer.price_ghs)}* at ${bestOffer.vendor_name}${
        bestOffer.vendor_location ? ` (${bestOffer.vendor_location})` : ""
      }`,
      `📊 Compare all Ghanaian vendors on PriceWise GH:`,
      url,
    ];
    setHref(`https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`);
  }, [product.name, product.slug, bestOffer.price_ghs, bestOffer.vendor_name, bestOffer.vendor_location]);

  return (
    <Button asChild variant="outline" size="lg">
      <a href={href} target="_blank" rel="noopener noreferrer">
        <Share2 className="mr-2 h-4 w-4" />
        Share on WhatsApp
      </a>
    </Button>
  );
}

function PriceAlertSection({
  productId,
  productName,
  bestPrice,
  variantId,
  variantLabel,
}: {
  productId: string;
  productName: string;
  bestPrice: number;
  variantId: string | null;
  variantLabel: string | null;
}) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [alerts, setAlerts] = useState<
    { id: string; target_price_ghs: number; active: boolean; created_at: string; variant_id: string | null }[]
  >([]);
  const [target, setTarget] = useState<string>(Math.floor(bestPrice * 0.9).toString());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // Load auth + alerts after mount (client-only)
  useEffect(() => {
    let mounted = true;
    const load = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!mounted) return;
      setUser(session?.user ?? null);
      if (session?.user) await refresh();
      setLoading(false);
    };
    void load();
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ?? null);
      if (session?.user) void refresh();
      else setAlerts([]);
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId, variantId]);

  const refresh = async () => {
    let q = supabase
      .from("price_alerts")
      .select("id, target_price_ghs, active, created_at, variant_id")
      .eq("product_id", productId)
      .order("created_at", { ascending: false });
    q = variantId ? q.eq("variant_id", variantId) : q.is("variant_id", null);
    const { data } = await q;
    type Row = { id: string; target_price_ghs: number | string; active: boolean; created_at: string; variant_id: string | null };
    setAlerts(
      ((data ?? []) as Row[]).map((a) => ({
        id: a.id,
        target_price_ghs: Number(a.target_price_ghs),
        active: a.active,
        created_at: a.created_at,
        variant_id: a.variant_id,
      }))
    );
  };

  const create = async () => {
    if (!user) return;
    const value = parseFloat(target);
    if (!value || value <= 0) {
      setMsg("Enter a valid target price");
      return;
    }
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.from("price_alerts").insert({
      product_id: productId,
      user_id: user.id,
      target_price_ghs: value,
      active: true,
      variant_id: variantId,
    } as never);
    setBusy(false);
    if (error) {
      setMsg(error.message);
      return;
    }
    const scope = variantLabel ? ` (${variantLabel})` : "";
    setMsg(`We'll notify you when ${productName}${scope} drops below ${formatGHS(value)}.`);
    await refresh();
  };

  const toggle = async (id: string, active: boolean) => {
    await supabase.from("price_alerts").update({ active: !active }).eq("id", id);
    await refresh();
  };

  const remove = async (id: string) => {
    await supabase.from("price_alerts").delete().eq("id", id);
    await refresh();
  };

  if (loading) {
    return (
      <Card className="mt-4 p-5 text-sm text-muted-foreground">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4" /> Loading price alerts…
        </div>
      </Card>
    );
  }

  if (!user) {
    return (
      <Card className="mt-4 p-5">
        <div className="flex items-start gap-3">
          <Bell className="mt-0.5 h-5 w-5 text-primary" />
          <div className="flex-1">
            <div className="font-medium">Get notified when the price drops</div>
            <p className="mt-1 text-sm text-muted-foreground">
              Sign in to set a target price — we&apos;ll email you the moment any vendor drops below it.
            </p>
            <Button asChild size="sm" className="mt-3">
              <Link to="/alerts">Sign in to set alert</Link>
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  const targetNum = parseFloat(target);
  const validTarget = !isNaN(targetNum) && targetNum > 0;
  const savingsVsBest = validTarget && targetNum < bestPrice ? bestPrice - targetNum : 0;
  const savingsPct = savingsVsBest > 0 ? savingsVsBest / bestPrice : 0;
  const aboveCurrent = validTarget && targetNum >= bestPrice;

  const presets: { label: string; value: number }[] = [
    { label: "−5%", value: Math.floor(bestPrice * 0.95) },
    { label: "−10%", value: Math.floor(bestPrice * 0.9) },
    { label: "−15%", value: Math.floor(bestPrice * 0.85) },
    { label: "−20%", value: Math.floor(bestPrice * 0.8) },
  ];

  return (
    <Card className="mt-4 p-5">
      <div className="flex items-center gap-2">
        <Bell className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-semibold">Price alerts</h2>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Current best price is{" "}
        <span className="font-semibold tabular-nums text-foreground">{formatGHS(bestPrice)}</span>.
        We&apos;ll email you when any vendor drops below your target.
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {presets.map((p) => {
          const active = parseFloat(target) === p.value;
          return (
            <button
              key={p.label}
              type="button"
              onClick={() => setTarget(p.value.toString())}
              className={cn(
                "tabular-nums rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                active
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-border bg-surface text-muted-foreground hover:border-primary/40 hover:text-foreground"
              )}
            >
              {p.label} · {formatGHS(p.value)}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
            ₵
          </span>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="Target price"
            className="pl-7 tabular-nums"
            aria-invalid={aboveCurrent || (target !== "" && !validTarget)}
          />
        </div>
        <Button onClick={create} disabled={busy || !validTarget}>
          {busy ? "Saving…" : "Create alert"}
        </Button>
      </div>

      {validTarget ? (
        aboveCurrent ? (
          <p className="mt-2 text-xs text-warning">
            Heads up — your target is at or above the current best price. You&apos;d be notified
            immediately. Try a lower number to wait for a real drop.
          </p>
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">
            You&apos;ll save{" "}
            <span className="font-semibold tabular-nums text-success">
              {formatGHS(savingsVsBest)}
            </span>{" "}
            ({formatPercent(savingsPct)}) vs. today&apos;s best price.
          </p>
        )
      ) : null}
      {msg ? <p className="mt-2 text-xs text-muted-foreground">{msg}</p> : null}

      {alerts.length > 0 ? (
        <ul className="mt-4 divide-y divide-border rounded-md border border-border">
          {alerts.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "inline-block h-2 w-2 rounded-full",
                    a.active ? "bg-success" : "bg-muted-foreground/40"
                  )}
                />
                <span className="tabular-nums font-medium">{formatGHS(a.target_price_ghs)}</span>
                <span className="text-xs text-muted-foreground">
                  {a.active ? "active" : "paused"}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => toggle(a.id, a.active)}
                  title={a.active ? "Pause alert" : "Resume alert"}
                >
                  {a.active ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => remove(a.id)}
                  title="Delete alert"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

// Append the vendor's affiliate tag to outbound URLs so the partner attributes
// the click (and any resulting sale) back to PriceWise GH.
function buildAffiliateUrl(offer: VendorOffer): string {
  if (!offer.affiliate_tag) return offer.product_url;
  try {
    const url = new URL(offer.product_url);
    // If the tag already contains "key=value", parse it; otherwise default to "tag".
    const eq = offer.affiliate_tag.indexOf("=");
    if (eq > 0) {
      const key = offer.affiliate_tag.slice(0, eq);
      const value = offer.affiliate_tag.slice(eq + 1);
      url.searchParams.set(key, value);
    } else {
      url.searchParams.set("tag", offer.affiliate_tag);
    }
    return url.toString();
  } catch {
    // Malformed URL — return as-is rather than break the link.
    return offer.product_url;
  }
}


// Track an outbound click. Uses sendBeacon when available so the request
// survives the navigation triggered by the link click; falls back to a
// fire-and-forget fetch via the supabase client.
function trackClick(
  _e: React.MouseEvent<HTMLAnchorElement>,
  productId: string,
  vendorId: string
) {
  try {
    const referrer = typeof window !== "undefined" ? window.location.pathname : null;
    const url = `${import.meta.env.VITE_SUPABASE_URL}/rest/v1/click_events`;
    const apikey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
    const payload = JSON.stringify({
      product_id: productId,
      vendor_id: vendorId,
      referrer,
    });
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([payload], { type: "application/json" });
      // sendBeacon doesn't allow custom headers, so use a tiny fetch with keepalive
      // when we need to attach the API key (PostgREST requires apikey + Authorization).
      void fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey,
          Authorization: `Bearer ${apikey}`,
          Prefer: "return=minimal",
        },
        body: blob,
        keepalive: true,
      }).catch(() => {});
    } else {
      void supabase.from("click_events").insert({
        product_id: productId,
        vendor_id: vendorId,
        referrer,
      });
    }
  } catch {
    // Tracking must never block the user — swallow errors silently.
  }
}

// Client-only "time ago" — avoids SSR/CSR hydration mismatch caused by Date.now()
function TimeAgo({ iso }: { iso: string }) {
  const [text, setText] = useState<string>("");
  useEffect(() => {
    const compute = () => {
      const diff = Date.now() - new Date(iso).getTime();
      const mins = Math.floor(diff / 60000);
      if (mins < 60) return `${Math.max(1, mins)}m ago`;
      const hrs = Math.floor(mins / 60);
      if (hrs < 24) return `${hrs}h ago`;
      const days = Math.floor(hrs / 24);
      return `${days}d ago`;
    };
    setText(compute());
    const t = setInterval(() => setText(compute()), 60000);
    return () => clearInterval(t);
  }, [iso]);
  return (
    <div className="inline-flex items-center gap-1 text-xs text-muted-foreground">
      <Clock className="h-3 w-3" />
      <span suppressHydrationWarning>{text || "—"}</span>
    </div>
  );
}
