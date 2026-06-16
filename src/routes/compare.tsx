// Side-by-side comparison of up to 3 variants of the same product. Users pick
// variants via checkboxes; the table shows attributes, best price, lowest
// vendor, vendor count, and stock — with the best-deal column highlighted.
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useMemo } from "react";
import { z } from "zod";
import { zodValidator, fallback } from "@tanstack/zod-adapter";
import { ArrowLeft, Sparkles, Store } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { formatGHS } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Axis, Variant } from "@/lib/variants";

const MAX_COMPARE = 3;

type Offer = {
  vendor_id: string;
  vendor_name: string;
  vendor_location: string;
  price_ghs: number;
  in_stock: boolean;
  product_url: string;
  variant_id: string | null;
};

type CompareData = {
  product: {
    id: string;
    slug: string;
    name: string;
    brand: string;
    image_url: string | null;
    attribute_axes: Axis[];
  };
  variants: Variant[];
  offers: Offer[];
};

const getCompareData = createServerFn({ method: "GET" })
  .inputValidator((slug: unknown) => {
    if (typeof slug !== "string" || !slug) throw new Error("slug required");
    return slug;
  })
  .handler(async ({ data: slug }) => {
    const sb = supabaseAdmin;
    const { data: product } = await sb
      .from("products")
      .select("id, slug, name, brand, image_url, attribute_axes")
      .eq("slug", slug)
      .maybeSingle();
    if (!product) return null;
    const sbAny = sb as unknown as { from: (t: string) => { select: (s: string) => { eq: (k: string, v: string) => { order: (c: string, o?: { ascending?: boolean }) => Promise<{ data: unknown[] | null }> } } } };
    const { data: variantsData } = await sbAny
      .from("variants")
      .select("id, product_id, sku, attributes, image_url, is_default")
      .eq("product_id", product.id)
      .order("created_at", { ascending: true });
    const { data: pricesData } = await sb
      .from("prices")
      .select("price_ghs, in_stock, product_url, variant_id, vendors(id, name, location)")
      .eq("product_id", product.id)
      .order("price_ghs", { ascending: true });
    const offers: Offer[] = ((pricesData ?? []) as unknown as Array<{
      price_ghs: number | string;
      in_stock: boolean;
      product_url: string;
      variant_id: string | null;
      vendors: { id: string; name: string; location: string } | null;
    }>).map((p) => ({
      vendor_id: p.vendors?.id ?? "",
      vendor_name: p.vendors?.name ?? "—",
      vendor_location: p.vendors?.location ?? "",
      price_ghs: Number(p.price_ghs),
      in_stock: p.in_stock,
      product_url: p.product_url,
      variant_id: p.variant_id,
    }));
    return {
      product: {
        id: product.id,
        slug: product.slug,
        name: product.name,
        brand: product.brand,
        image_url: product.image_url,
        attribute_axes: ((product as unknown as { attribute_axes?: Axis[] | null }).attribute_axes ?? []) as Axis[],
      },
      variants: (variantsData ?? []) as unknown as Variant[],
      offers,
    } satisfies CompareData;
  });

const compareSearchSchema = z.object({
  product: fallback(z.string(), "").default(""),
  v: fallback(z.string(), "").default(""),
});

export const Route = createFileRoute("/compare")({
  validateSearch: zodValidator(compareSearchSchema),
  loaderDeps: ({ search }) => ({ product: search.product }),
  loader: async ({ deps }) => {
    if (!deps.product) return null;
    const data = await getCompareData({ data: deps.product });
    if (!data) throw notFound();
    return data;
  },
  head: () => ({
    meta: [
      { title: "Compare variants — PriceWise GH" },
      { name: "description", content: "Pick up to 3 variants and compare prices side-by-side." },
    ],
  }),
  errorComponent: ({ error }) => (
    <div className="mx-auto max-w-3xl px-4 py-20 text-center">
      <h1 className="text-2xl font-semibold">Couldn&apos;t load comparison</h1>
      <p className="mt-2 text-sm text-muted-foreground">{error.message}</p>
    </div>
  ),
  notFoundComponent: () => (
    <div className="mx-auto max-w-3xl px-4 py-20 text-center">
      <h1 className="text-2xl font-semibold">Product not found</h1>
    </div>
  ),
  component: ComparePage,
});

function ComparePage() {
  const data = Route.useLoaderData() as CompareData | null;
  const search = Route.useSearch();
  const navigate = Route.useNavigate();

  if (!data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <h1 className="text-2xl font-semibold">Pick a product to compare</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Open any product page and tap <span className="text-foreground">Compare variants</span>.
        </p>
      </div>
    );
  }

  const selectedIds = useMemo(() => new Set(search.v.split(",").map((s: string) => s.trim()).filter(Boolean)), [search.v]);
  const selectedVariants = data.variants.filter((v) => selectedIds.has(v.id)).slice(0, MAX_COMPARE);
  const axes = data.product.attribute_axes.length > 0
    ? data.product.attribute_axes
    : Object.keys(data.variants[0]?.attributes ?? {}).map((slug) => ({ slug, name: slug, values: [] as string[] }));

  // Per-variant stats
  const stats = selectedVariants.map((v) => {
    const offs = data.offers.filter((o) => o.variant_id === v.id);
    const inStock = offs.filter((o) => o.in_stock);
    const best = inStock[0] ?? offs[0];
    const high = offs[offs.length - 1];
    return {
      variant: v,
      offers: offs,
      best,
      high,
      inStockCount: inStock.length,
    };
  });

  const lowestBest = stats.reduce<number | null>(
    (min: number | null, s) => (s.best && (min == null || s.best.price_ghs < min) ? s.best.price_ghs : min),
    null
  );

  const toggleVariant = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else if (next.size < MAX_COMPARE) next.add(id);
    else { return; }
    void navigate({ search: (prev: { product: string; v: string }) => ({ ...prev, v: Array.from(next).join(",") }), replace: true });
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Link
        to="/product/$slug"
        params={{ slug: data.product.slug }}
        className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3 w-3" /> Back to {data.product.name}
      </Link>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">Compare variants</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Choose up to {MAX_COMPARE} variants of <span className="text-foreground">{data.product.name}</span> to compare side-by-side.
      </p>

      <Card className="mt-6 p-5">
        <h2 className="text-sm font-semibold">Pick variants ({selectedVariants.length}/{MAX_COMPARE})</h2>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {data.variants.map((v) => {
            const checked = selectedIds.has(v.id);
            const disabled = !checked && selectedVariants.length >= MAX_COMPARE;
            return (
              <label
                key={v.id}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm",
                  checked ? "border-primary bg-primary/10" : "border-border bg-surface",
                  disabled && "cursor-not-allowed opacity-50"
                )}
              >
                <Checkbox checked={checked} disabled={disabled} onCheckedChange={() => toggleVariant(v.id)} />
                <span className="truncate">{Object.values(v.attributes ?? {}).join(" · ") || v.sku}</span>
              </label>
            );
          })}
        </div>
      </Card>

      {selectedVariants.length === 0 ? (
        <Card className="mt-6 p-8 text-center text-sm text-muted-foreground">
          Select up to {MAX_COMPARE} variants above to see a price comparison.
        </Card>
      ) : (
        <Card className="mt-6 overflow-x-auto p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-44">Attribute</TableHead>
                {stats.map((s) => {
                  const isBest = s.best && lowestBest != null && s.best.price_ghs === lowestBest;
                  return (
                    <TableHead key={s.variant.id} className={cn(isBest && "bg-primary/10")}>
                      <div className="flex items-center gap-2">
                        <span>{Object.values(s.variant.attributes ?? {}).join(" · ") || s.variant.sku}</span>
                        {isBest ? (
                          <Badge className="gap-1"><Sparkles className="h-3 w-3" /> Best deal</Badge>
                        ) : null}
                      </div>
                    </TableHead>
                  );
                })}
              </TableRow>
            </TableHeader>
            <TableBody>
              {axes.map((axis) => (
                <TableRow key={axis.slug}>
                  <TableCell className="font-medium capitalize">{axis.name}</TableCell>
                  {stats.map((s) => (
                    <TableCell key={s.variant.id}>{s.variant.attributes?.[axis.slug] ?? "—"}</TableCell>
                  ))}
                </TableRow>
              ))}
              <TableRow>
                <TableCell className="font-medium">Best price</TableCell>
                {stats.map((s) => {
                  const isBest = s.best && lowestBest != null && s.best.price_ghs === lowestBest;
                  return (
                    <TableCell key={s.variant.id} className={cn("tabular-nums", isBest && "bg-primary/10 font-semibold text-primary")}>
                      {s.best ? formatGHS(s.best.price_ghs) : "—"}
                    </TableCell>
                  );
                })}
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Cheapest vendor</TableCell>
                {stats.map((s) => (
                  <TableCell key={s.variant.id}>
                    {s.best ? (
                      <a href={s.best.product_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                        <Store className="h-3 w-3" /> {s.best.vendor_name}
                      </a>
                    ) : "—"}
                  </TableCell>
                ))}
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Price range</TableCell>
                {stats.map((s) => (
                  <TableCell key={s.variant.id} className="tabular-nums text-xs text-muted-foreground">
                    {s.best && s.high && s.high.price_ghs > s.best.price_ghs
                      ? `${formatGHS(s.best.price_ghs)} – ${formatGHS(s.high.price_ghs)}`
                      : s.best ? formatGHS(s.best.price_ghs) : "—"}
                  </TableCell>
                ))}
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Vendors</TableCell>
                {stats.map((s) => (
                  <TableCell key={s.variant.id}>
                    <span className="text-foreground">{s.offers.length}</span>{" "}
                    <span className="text-xs text-muted-foreground">({s.inStockCount} in stock)</span>
                  </TableCell>
                ))}
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Savings vs most expensive</TableCell>
                {stats.map((s) => {
                  const save = s.best && s.high && s.high.price_ghs > s.best.price_ghs ? s.high.price_ghs - s.best.price_ghs : 0;
                  return (
                    <TableCell key={s.variant.id} className="tabular-nums">
                      {save > 0 ? <span className="text-success">−{formatGHS(save)}</span> : "—"}
                    </TableCell>
                  );
                })}
              </TableRow>
            </TableBody>
          </Table>
        </Card>
      )}

      {selectedVariants.length > 0 ? (
        <div className="mt-6 flex justify-end">
          <Button asChild>
            <Link to="/product/$slug" params={{ slug: data.product.slug }}>Back to product</Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
