import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { ProductCard, type ProductCardData } from "@/components/product-card";
import { descendantSlugs, childrenOf, type CategoryNode } from "@/lib/categories";

type CategoryInfo = { slug: string; name: string };
type Subcat = { slug: string; name: string };

const getCategoryData = createServerFn({ method: "GET" })
  .inputValidator((slug: unknown) => {
    if (typeof slug !== "string" || !slug.trim()) throw new Error("invalid");
    return slug;
  })
  .handler(async ({ data: slug }): Promise<{ category: CategoryInfo; subcategories: Subcat[]; products: ProductCardData[] }> => {
    const sb = supabaseAdmin;

    // Pull the full category tree once — small table.
    const { data: allCats } = await sb.from("categories").select("id, slug, name, sort_order, parent_id");
    const tree: CategoryNode[] = (allCats ?? []).map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      sort_order: c.sort_order ?? 0,
      parent_id: c.parent_id ?? null,
    }));

    const node = tree.find((c) => c.slug === slug);
    const slugs = descendantSlugs(tree, slug);
    const info: CategoryInfo = node ? { slug: node.slug, name: node.name } : { slug, name: slug };
    const subcategories: Subcat[] = node
      ? childrenOf(tree, node.slug).map((c) => ({ slug: c.slug, name: c.name }))
      : [];

    // Match products where primary `category` is in the slug set, OR the array column contains any of them.
    const orClauses = [
      `category.in.(${slugs.map((s) => `"${s}"`).join(",")})`,
      ...slugs.map((s) => `categories.cs.{${s}}`),
    ].join(",");

    const { data: products } = await sb
      .from("products")
      .select("id, slug, name, brand, image_url")
      .or(orClauses)
      .order("name", { ascending: true });

    const ids = (products ?? []).map((p) => p.id);
    if (ids.length === 0) {
      if (!node) throw new Error("not_found");
      return { category: info, subcategories, products: [] };
    }

    const [pricesRes, dealsRes] = await Promise.all([
      sb.from("prices").select("product_id, price_ghs").in("product_id", ids),
      sb.from("deal_scores").select("product_id, avg_30d, discount_pct").in("product_id", ids),
    ]);

    const best = new Map<string, { price: number; count: number }>();
    (pricesRes.data ?? []).forEach((r) => {
      const price = Number(r.price_ghs);
      const cur = best.get(r.product_id);
      if (!cur) best.set(r.product_id, { price, count: 1 });
      else { cur.count += 1; if (price < cur.price) cur.price = price; }
    });

    const dealMap = new Map<string, { avg_30d: number; discount_pct: number }>();
    (dealsRes.data ?? []).forEach((d) => {
      dealMap.set(d.product_id, { avg_30d: Number(d.avg_30d), discount_pct: Number(d.discount_pct) });
    });

    const cards: ProductCardData[] = (products ?? [])
      .map((p) => {
        const b = best.get(p.id);
        const d = dealMap.get(p.id);
        return {
          slug: p.slug,
          name: p.name,
          brand: p.brand,
          image_url: p.image_url,
          best_price: b?.price ?? null,
          vendor_count: b?.count ?? 0,
          avg_30d: d?.avg_30d ?? null,
          discount_pct: d?.discount_pct ?? null,
        };
      })
      .sort((a, b) => (a.best_price ?? Infinity) - (b.best_price ?? Infinity));

    return { category: info, subcategories, products: cards };
  });

export const Route = createFileRoute("/category/$slug")({
  component: CategoryPage,
  loader: async ({ params }) => {
    try {
      return await getCategoryData({ data: params.slug });
    } catch {
      throw notFound();
    }
  },
  head: ({ loaderData }) => {
    const name = loaderData?.category.name ?? "Category";
    const count = loaderData?.products.length ?? 0;
    const title = `${name} in Ghana — Compare ${count} prices | PriceWise GH`;
    const description = `Compare ${name.toLowerCase()} prices across Ghana's top vendors. ${count} products listed.`;

    const itemList = {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: `${name} in Ghana`,
      numberOfItems: count,
      itemListElement: (loaderData?.products ?? []).slice(0, 30).map((p, i) => ({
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
      ],
      scripts: [{ type: "application/ld+json", children: JSON.stringify(itemList) }],
    };
  },
  notFoundComponent: () => (
    <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
      <h1 className="text-3xl font-semibold">Category not found</h1>
      <p className="mt-2 text-muted-foreground">Try one of the categories on the homepage.</p>
      <Link to="/" className="mt-6 inline-block text-sm text-primary hover:underline">Back to home</Link>
    </div>
  ),
});

function CategoryPage() {
  const { category, subcategories, products } = Route.useLoaderData();

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10">
      <nav className="mb-4 flex items-center gap-2 text-xs text-muted-foreground">
        <Link to="/" className="hover:text-foreground">Home</Link>
        <span>/</span>
        <Link to="/categories" className="hover:text-foreground">Categories</Link>
        <span>/</span>
        <span className="capitalize text-foreground">{category.name}</span>
      </nav>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{category.name} in Ghana</h1>
      <p className="mt-2 text-sm text-muted-foreground sm:text-base">
        Compare {category.name.toLowerCase()} prices across Ghana's top vendors.
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        {products.length} {products.length === 1 ? "product" : "products"} · sorted by price
      </p>

      {subcategories.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground self-center mr-1">
            Subcategories:
          </span>
          {subcategories.map((s: Subcat) => (
            <Link
              key={s.slug}
              to="/category/$slug"
              params={{ slug: s.slug }}
              className="rounded-full border border-border bg-surface px-3 py-1 text-xs capitalize hover:border-primary/40 hover:bg-surface-elevated"
            >
              {s.name}
            </Link>
          ))}
        </div>
      )}

      {products.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-border bg-surface/30 p-12 text-center text-sm text-muted-foreground">
          No products in this category yet.
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {products.map((p: ProductCardData) => (
            <ProductCard key={p.slug} p={p} />
          ))}
        </div>
      )}
    </div>
  );
}
