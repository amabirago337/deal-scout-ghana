// Server-only data helpers shared between server functions and /api/* REST routes.
// Do NOT import from client code — this file is named *.server.ts so the bundler
// blocks it from the client bundle.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { ProductCardData } from "@/components/product-card";

export type Category = string;

export type SearchParams = {
  q: string;
  category: string;
  brand: string;
  location: string;
  min: number;
  max: number;
  sort: "relevance" | "price_asc" | "price_desc" | "discount";
};

export type SearchResults = {
  products: ProductCardData[];
  total: number;
  brands: { brand: string; count: number }[];
  locations: { location: string; count: number }[];
  priceMin: number;
  priceMax: number;
};

/**
 * Run a product search using the trigram-backed search_products RPC.
 * Falls back gracefully if the RPC is unavailable.
 */
export async function searchProducts(q: SearchParams): Promise<SearchResults> {
  const sb = supabaseAdmin;

  const term = q.q.trim();
  const brandFilter = q.brand || undefined;

  // Resolve descendant slugs for the selected category (parent + all children).
  let categorySlugs: string[] | null = null;
  if (q.category) {
    const { data: allCats } = await sb.from("categories").select("id, slug, parent_id");
    const { descendantSlugs } = await import("@/lib/categories");
    const list = (allCats ?? []).map((c) => ({
      id: c.id, slug: c.slug, name: "", sort_order: 0, parent_id: c.parent_id ?? null,
    }));
    categorySlugs = descendantSlugs(list, q.category);
  }

  // 1. Trigram-ranked candidate IDs — RPC only supports a single slug, so when we
  // have multiple descendant slugs we skip the SQL category filter and post-filter below.
  const { data: ranked, error: rpcErr } = await sb.rpc("search_products", {
    q: term,
    category_filter: categorySlugs && categorySlugs.length === 1 ? categorySlugs[0] : undefined,
    brand_filter: brandFilter,
    result_limit: 600,
  });

  if (rpcErr) {
    console.error("search_products RPC failed:", rpcErr);
    return { products: [], total: 0, brands: [], locations: [], priceMin: 0, priceMax: 0 };
  }

  type RankRow = { id: string; score: number };
  const rankRows = (ranked ?? []) as RankRow[];
  const ids = rankRows.map((r) => r.id);
  if (ids.length === 0) {
    return { products: [], total: 0, brands: [], locations: [], priceMin: 0, priceMax: 0 };
  }

  const scoreById = new Map<string, number>();
  rankRows.forEach((r) => scoreById.set(r.id, Number(r.score)));

  // 2. Fetch full product rows and prices/deal scores
  const [productsRes, pricesRes, dealsRes] = await Promise.all([
    sb.from("products").select("id, slug, name, brand, image_url, category, categories").in("id", ids),
    sb.from("prices").select("product_id, price_ghs, in_stock, vendors!inner(location)").in("product_id", ids),
    sb.from("deal_scores").select("product_id, avg_30d, discount_pct").in("product_id", ids),
  ]);

  let products = productsRes.data ?? [];

  // Post-filter by descendant slug set when filter resolved to multiple slugs.
  if (categorySlugs && categorySlugs.length > 1) {
    const allowed = new Set(categorySlugs);
    products = products.filter((p) => {
      const arr = (p as { categories?: string[] | null }).categories ?? [];
      return allowed.has(p.category) || arr.some((s) => allowed.has(s));
    });
  }

  type PR = {
    product_id: string;
    price_ghs: number | string;
    in_stock: boolean;
    vendors: { location: string } | null;
  };
  const rows = (pricesRes.data ?? []) as PR[];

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

  const dealMap = new Map<string, { avg_30d: number; discount_pct: number }>();
  (dealsRes.data ?? []).forEach((d) => {
    dealMap.set(d.product_id, { avg_30d: Number(d.avg_30d), discount_pct: Number(d.discount_pct) });
  });

  // 3. Facets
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

  // 4. Filters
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

  // 5. Cards + sort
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
  else {
    // relevance: preserve trigram ranking from the RPC
    cards.sort((a, b) => {
      const sa = scoreById.get(products.find((p) => p.slug === a.slug)?.id ?? "") ?? 0;
      const sb2 = scoreById.get(products.find((p) => p.slug === b.slug)?.id ?? "") ?? 0;
      return sb2 - sa;
    });
  }

  return {
    products: cards.slice(0, 60),
    total: cards.length,
    brands: Array.from(brandCounts.entries())
      .map(([brand, count]) => ({ brand, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20),
    locations: Array.from(locationCounts.entries()).map(([location, count]) => ({ location, count })),
    priceMin: priceMin === Infinity ? 0 : Math.floor(priceMin),
    priceMax: priceMax === -Infinity ? 0 : Math.ceil(priceMax),
  };
}

export type DealsParams = { category: "all" | string };
export type DealRow = ProductCardData & {
  product_id: string;
  category: string;
  categories: string[];
  vendor_name: string | null;
  savings: number;
};

export async function getDeals({ category }: DealsParams): Promise<{ deals: DealRow[]; topDeal: DealRow | null }> {
  const sb = supabaseAdmin;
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
  if (category !== "all") {
    const { data: allCats } = await sb.from("categories").select("id, slug, parent_id");
    const { descendantSlugs } = await import("@/lib/categories");
    const list = (allCats ?? []).map((c) => ({
      id: c.id, slug: c.slug, name: "", sort_order: 0, parent_id: c.parent_id ?? null,
    }));
    const allowed = new Set(descendantSlugs(list, category));
    filtered = all.filter((d) => allowed.has(d.category) || d.categories.some((s) => allowed.has(s)));
  }
  return { deals: filtered, topDeal: filtered[0] ?? null };
}
