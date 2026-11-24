import { cached } from "@/lib/edge-cache.server";
import { descendantSlugs } from "@/lib/categories";
// Server-only data helpers shared between server functions and /api/* REST routes.
// Do NOT import from client code — this file is named *.server.ts so the bundler
// blocks it from the client bundle.
import { supabasePublic } from "@/integrations/supabase/public.server";
import type { ProductCardData } from "@/components/product-card";
import { parseQuery } from "@/lib/query-parser";
import { variantMatches, pickVariant, type Variant } from "@/lib/variants";

export type Category = string;

export type SearchParams = {
  q: string;
  category: string;
  brand: string;
  location: string;
  min: number;
  max: number;
  sort: "relevance" | "price_asc" | "price_desc" | "discount";
  /** Variant attribute filters: { condition: "Used", storage: "256GB" }. */
  attrs?: Record<string, string>;
};

export type AttrFacet = {
  slug: string;
  values: { value: string; count: number }[];
};

export type SearchResults = {
  products: ProductCardData[];
  total: number;
  brands: { brand: string; count: number }[];
  locations: { location: string; count: number }[];
  priceMin: number;
  priceMax: number;
  /** Variant facets aggregated across products in the result set. */
  attrFacets: AttrFacet[];
  /** Filters detected from the user's free-text query (after parsing). */
  detectedAttrs: Record<string, string>;
};

/**
 * Run a product search using the trigram-backed search_products RPC.
 * Falls back gracefully if the RPC is unavailable.
 */
function getCatalogCategoryTree() {
  return cached("catalog:category-tree", 120, async () => {
    const sb = supabasePublic;
    const { data: allCats, error } = await sb
      .from("categories")
      .select("id, slug, name, sort_order, parent_id");
    if (error) throw error;
    return (allCats ?? []).map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      sort_order: c.sort_order ?? 0,
      parent_id: c.parent_id ?? null,
    }));
  });
}

export async function searchProducts(
  q: SearchParams,
  categoryTree?: Awaited<ReturnType<typeof getCatalogCategoryTree>>,
): Promise<SearchResults> {
  const sb = supabasePublic;

  // 0. Parse free-text for attribute hints, merge with explicit attrs.
  const rawTerm = (q.q ?? "").trim();
  const parsed = parseQuery(rawTerm);
  const attrFilters: Record<string, string> = { ...(q.attrs ?? {}) };
  for (const [k, v] of Object.entries(parsed.attributes)) {
    if (!attrFilters[k]) attrFilters[k] = v;
  }
  const term = parsed.cleaned;
  const brandFilter = q.brand || undefined;

  // Resolve descendant slugs for the selected category (parent + all children).
  let categorySlugs: string[] | null = null;
  if (q.category) {
    const list = categoryTree ?? await getCatalogCategoryTree();
    categorySlugs = descendantSlugs(list, q.category);
  }

  // 1. Trigram-ranked candidate IDs.
  const { data: ranked, error: rpcErr } = await sb.rpc("search_products", {
    q: term,
    category_filter: categorySlugs && categorySlugs.length === 1 ? categorySlugs[0] : undefined,
    brand_filter: brandFilter,
    result_limit: 600,
  });

  if (rpcErr) {
    console.error("search_products RPC failed:", rpcErr);
    return emptyResults(parsed.attributes);
  }

  type RankRow = { id: string; score: number };
  const rankRows = (ranked ?? []) as RankRow[];
  const ids = rankRows.map((r) => r.id);
  if (ids.length === 0) {
    return emptyResults(parsed.attributes);
  }

  const scoreById = new Map<string, number>();
  rankRows.forEach((r) => scoreById.set(r.id, Number(r.score)));

  // Fetch offer-backed variants with prices so unpriced variants cannot crowd out priced ones.
  const [productsRes, pricesRes, dealsRes] = await Promise.all([
    sb.from("products").select("id, slug, name, brand, image_url, category, categories, attribute_axes").in("id", ids),
    sb.from("prices").select("product_id, variant_id, vendor_id, price_ghs, in_stock, vendors!inner(location), variants(id, product_id, sku, attributes, image_url, is_default)").in("product_id", ids),
    sb.from("deal_scores").select("product_id, avg_30d, discount_pct").in("product_id", ids),
  ]);

  type ProductRow = {
    id: string;
    slug: string;
    name: string;
    brand: string;
    image_url: string | null;
    category: string;
    categories: string[] | null;
    attribute_axes: unknown;
  };
  let products = (productsRes.data ?? []) as ProductRow[];

  // Category descendant post-filter when multiple slugs are allowed.
  if (categorySlugs && categorySlugs.length > 1) {
    const allowed = new Set(categorySlugs);
    products = products.filter((p) => {
      const arr = p.categories ?? [];
      return allowed.has(p.category) || arr.some((s) => allowed.has(s));
    });
  }

  type PR = {
    product_id: string;
    variant_id: string | null;
    price_ghs: number | string;
    in_stock: boolean;
    vendor_id: string;
    vendors: { location: string } | null;
    variants: Variant | null;
  };
  const priceRows = (pricesRes.data ?? []) as PR[];
  const variantsByProduct = new Map<string, Map<string, Variant>>();
  for (const row of priceRows) {
    const variant = row.variants;
    if (!variant || variant.product_id !== row.product_id) continue;
    const byId = variantsByProduct.get(row.product_id) ?? new Map<string, Variant>();
    byId.set(variant.id, { ...variant, attributes: variant.attributes ?? {} });
    variantsByProduct.set(row.product_id, byId);
  }

  // Group prices by product → variant_id (or "__none__" for variant-less prices).
  type PriceAgg = { best: number; vendorIds: Set<string>; locations: Set<string> };
  const pricesByProductVariant = new Map<string, Map<string, PriceAgg>>();
  for (const r of priceRows) {
    const key = r.variant_id ?? "__none__";
    let perProduct = pricesByProductVariant.get(r.product_id);
    if (!perProduct) {
      perProduct = new Map();
      pricesByProductVariant.set(r.product_id, perProduct);
    }
    const cur = perProduct.get(key);
    const price = Number(r.price_ghs);
    const loc = r.vendors?.location ?? "";
    if (!cur) {
      perProduct.set(key, { best: price, vendorIds: new Set([r.vendor_id]), locations: new Set([loc]) });
    } else {
      cur.vendorIds.add(r.vendor_id);
      cur.locations.add(loc);
      if (price < cur.best) cur.best = price;
    }
  }

  const dealMap = new Map<string, { avg_30d: number; discount_pct: number }>();
  (dealsRes.data ?? []).forEach((d) => {
    dealMap.set(d.product_id, { avg_30d: Number(d.avg_30d), discount_pct: Number(d.discount_pct) });
  });

  // 3. Per-product, derive matching variants given attr filters,
  // aggregate best price across them, detect ambiguity.
  const minP = q.min > 0 ? q.min : 0;
  const maxP = q.max > 0 ? q.max : Infinity;
  const wantLocation = q.location;

  type Card = ProductCardData & { _id: string };
  const cards: Card[] = [];
  const brandCounts = new Map<string, number>();
  const locationCounts = new Map<string, number>();
  const facetAcc: Record<string, Map<string, number>> = {};
  let priceMin = Infinity;
  let priceMax = -Infinity;

  for (const p of products) {
    const allVariants = Array.from(variantsByProduct.get(p.id)?.values() ?? []);
    const perVariantPrices = pricesByProductVariant.get(p.id);
    if (!perVariantPrices || perVariantPrices.size === 0) continue;

    // Variants that survive the attribute filter. When the product has no variants,
    // treat its variant-less prices (__none__ key) as a single implicit variant.
    const matchingVariants = allVariants.filter((v) => variantMatches(v, attrFilters));

    // Show facets for offered variants, including alternatives outside the current filter.
    for (const v of allVariants) {
      for (const [slug, value] of Object.entries(v.attributes ?? {})) {
        if (!value) continue;
        const m = facetAcc[slug] ?? new Map<string, number>();
        m.set(value, (m.get(value) ?? 0) + 1);
        facetAcc[slug] = m;
      }
    }

    // Drop products whose variants don't match the requested attrs.
    if (allVariants.length > 0 && Object.keys(attrFilters).length > 0 && matchingVariants.length === 0) {
      continue;
    }

    // Compute best matching price across the matching variants (or variantless).
    let best = Infinity;
    const vendorIds = new Set<string>();
    const locs = new Set<string>();
    if (allVariants.length === 0) {
      // Use legacy offers that have no variant attached.
      const agg = perVariantPrices.get("__none__");
      if (!agg) continue;
      best = agg.best;
      agg.vendorIds.forEach((id) => vendorIds.add(id));
      agg.locations.forEach((l) => locs.add(l));
    } else {
      const considered = matchingVariants.length > 0 ? matchingVariants : allVariants;
      for (const v of considered) {
        const agg = perVariantPrices.get(v.id);
        if (!agg) continue;
        if (agg.best < best) best = agg.best;
        agg.vendorIds.forEach((id) => vendorIds.add(id));
        agg.locations.forEach((l) => locs.add(l));
      }
      if (vendorIds.size === 0) continue;
    }

    if (best < minP || best > maxP) continue;
    if (wantLocation && !locs.has(wantLocation)) continue;

    brandCounts.set(p.brand, (brandCounts.get(p.brand) ?? 0) + 1);
    if (best < priceMin) priceMin = best;
    if (best > priceMax) priceMax = best;
    for (const l of locs) locationCounts.set(l, (locationCounts.get(l) ?? 0) + 1);

    // Ambiguity: when matching variants span multiple values on an axis the user
    // didn't pin, the card should show a choice prompt.
    const pickedVariant = pickVariant(allVariants, attrFilters);
    const ambiguousAxes: Array<{ slug: string; values: string[] }> = [];
    if (matchingVariants.length > 1) {
      const valuesByAxis: Record<string, Set<string>> = {};
      for (const v of matchingVariants) {
        for (const [slug, value] of Object.entries(v.attributes ?? {})) {
          if (attrFilters[slug]) continue; // user already picked this axis
          (valuesByAxis[slug] ??= new Set()).add(value);
        }
      }
      for (const [slug, set] of Object.entries(valuesByAxis)) {
        if (set.size > 1) ambiguousAxes.push({ slug, values: Array.from(set).sort() });
      }
    }

    const d = dealMap.get(p.id);
    cards.push({
      _id: p.id,
      slug: p.slug,
      name: p.name,
      brand: p.brand,
      image_url: pickedVariant?.image_url ?? p.image_url,
      best_price: best,
      avg_30d: d?.avg_30d ?? null,
      discount_pct: d?.discount_pct ?? null,
      vendor_count: vendorIds.size,
      variant_label: pickedVariant
        ? Object.entries(pickedVariant.attributes ?? {}).map(([, v]) => v).filter(Boolean).join(" · ")
        : undefined,
      ambiguous_axes: ambiguousAxes.length > 0 ? ambiguousAxes : undefined,
    });
  }

  // Sorting
  if (q.sort === "price_asc") cards.sort((a, b) => (a.best_price ?? 0) - (b.best_price ?? 0));
  else if (q.sort === "price_desc") cards.sort((a, b) => (b.best_price ?? 0) - (a.best_price ?? 0));
  else if (q.sort === "discount") cards.sort((a, b) => (b.discount_pct ?? 0) - (a.discount_pct ?? 0));
  else {
    cards.sort((a, b) => (scoreById.get(b._id) ?? 0) - (scoreById.get(a._id) ?? 0));
  }

  const attrFacets: AttrFacet[] = Object.entries(facetAcc)
    .map(([slug, m]) => ({
      slug,
      values: Array.from(m.entries())
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)),
    }))
    .sort((a, b) => a.slug.localeCompare(b.slug));

  // Strip internal _id before returning
  const cleanCards = cards.slice(0, 60).map(({ _id, ...rest }) => {
    void _id;
    return rest;
  });

  return {
    products: cleanCards,
    total: cards.length,
    brands: Array.from(brandCounts.entries())
      .map(([brand, count]) => ({ brand, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20),
    locations: Array.from(locationCounts.entries()).map(([location, count]) => ({ location, count })),
    priceMin: priceMin === Infinity ? 0 : Math.floor(priceMin),
    priceMax: priceMax === -Infinity ? 0 : Math.ceil(priceMax),
    attrFacets,
    detectedAttrs: parsed.attributes,
  };
}

function emptyResults(detected: Record<string, string>): SearchResults {
  return {
    products: [],
    total: 0,
    brands: [],
    locations: [],
    priceMin: 0,
    priceMax: 0,
    attrFacets: [],
    detectedAttrs: detected,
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

/* ------------------------------------------------------------------ */
/* Category browse page (search engine scoped to one category)         */
/* ------------------------------------------------------------------ */

export type CategoryCrumb = { slug: string; name: string };

export type CategoryPageData = {
  category: CategoryCrumb;
  ancestors: CategoryCrumb[];
  subcategories: CategoryCrumb[];
  results: SearchResults;
};

export async function getCategoryPageData(
  params: SearchParams & { slug: string }
): Promise<CategoryPageData> {
  const tree = await getCatalogCategoryTree();

  const node = tree.find((c) => c.slug === params.slug);
  if (!node) throw new Error("not_found");

  const { childrenOf, ancestorIds } = await import("@/lib/categories");
  const ancestors = ancestorIds(tree, node.id)
    .map((id) => tree.find((c) => c.id === id))
    .filter(Boolean)
    .reverse()
    .map((c) => ({ slug: c!.slug, name: c!.name }));
  const subcategories = childrenOf(tree, node.slug).map((c) => ({ slug: c.slug, name: c.name }));

  // When the visitor drills into a subcategory chip we honour it, otherwise the
  // page category itself scopes the search (descendants included).
  const effectiveCategory = params.category || node.slug;
  const results = await searchProducts({ ...params, category: effectiveCategory }, tree);

  return {
    category: { slug: node.slug, name: node.name },
    ancestors,
    subcategories,
    results,
  };
}
