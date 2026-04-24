import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { ProductCard, type ProductCardData } from "@/components/product-card";

const VALID_CATEGORIES = ["phones", "tvs", "laptops", "audio", "appliances"] as const;
type Category = (typeof VALID_CATEGORIES)[number];

const CATEGORY_COPY: Record<Category, { title: string; subtitle: string; description: string }> = {
  phones: {
    title: "Phones in Ghana",
    subtitle: "Compare smartphone prices across Ghanaian vendors",
    description: "Latest iPhone, Samsung, Tecno, Infinix and more — compared across Jumia, Compughana, Telefonika, Franko Trading and other Ghanaian vendors.",
  },
  tvs: {
    title: "TVs in Ghana",
    subtitle: "Find the lowest TV prices in Ghana",
    description: "4K, OLED, smart TVs from Samsung, Hisense, LG, TCL and more — compared across Ghana's top electronics vendors.",
  },
  laptops: {
    title: "Laptops in Ghana",
    subtitle: "Compare laptop prices side by side",
    description: "MacBooks, gaming laptops, Chromebooks and ultrabooks from Apple, Dell, HP, Lenovo and Asus — best Ghanaian prices in one place.",
  },
  audio: {
    title: "Audio in Ghana",
    subtitle: "Headphones, earbuds, and speakers compared",
    description: "Bose, JBL, Sony, Anker, Oraimo — compare audio gear across Ghanaian vendors and find the best price.",
  },
  appliances: {
    title: "Home appliances in Ghana",
    subtitle: "Fridges, microwaves, ACs and more",
    description: "Home appliances from Bruhm, Midea, Haier, Binatone and Nasco — compared across Ghana's top vendors.",
  },
};

const getCategoryData = createServerFn({ method: "GET" })
  .inputValidator((slug: unknown) => {
    if (typeof slug !== "string") throw new Error("invalid");
    if (!(VALID_CATEGORIES as readonly string[]).includes(slug)) throw new Error("invalid_category");
    return slug as Category;
  })
  .handler(async ({ data: category }): Promise<{ category: Category; products: ProductCardData[] }> => {
    const sb = supabaseAdmin;
    const { data: products } = await sb
      .from("products")
      .select("id, slug, name, brand, image_url")
      .eq("category", category)
      .order("name", { ascending: true });

    const ids = (products ?? []).map((p) => p.id);
    if (ids.length === 0) return { category, products: [] };

    const [pricesRes, dealsRes] = await Promise.all([
      sb.from("prices").select("product_id, price_ghs").in("product_id", ids),
      sb.from("deal_scores").select("product_id, avg_30d, discount_pct").in("product_id", ids),
    ]);

    const best = new Map<string, { price: number; count: number }>();
    (pricesRes.data ?? []).forEach((r) => {
      const price = Number(r.price_ghs);
      const cur = best.get(r.product_id);
      if (!cur) best.set(r.product_id, { price, count: 1 });
      else {
        cur.count += 1;
        if (price < cur.price) cur.price = price;
      }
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

    return { category, products: cards };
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
  head: ({ params, loaderData }) => {
    const slug = params.slug as Category;
    const copy = CATEGORY_COPY[slug];
    if (!copy) {
      return { meta: [{ title: "Category — PriceWise GH" }] };
    }
    const count = loaderData?.products.length ?? 0;
    const title = `${copy.title} — Compare ${count} prices | PriceWise GH`;
    const description = copy.description;

    const itemList = {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: copy.title,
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
  const { category, products } = Route.useLoaderData() as { category: Category; products: ProductCardData[] };
  const copy = CATEGORY_COPY[category];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10">
      <nav className="mb-4 flex items-center gap-2 text-xs text-muted-foreground">
        <Link to="/" className="hover:text-foreground">Home</Link>
        <span>/</span>
        <span className="capitalize text-foreground">{category}</span>
      </nav>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{copy.title}</h1>
      <p className="mt-2 text-sm text-muted-foreground sm:text-base">{copy.subtitle}</p>
      <p className="mt-1 text-sm text-muted-foreground">
        {products.length} {products.length === 1 ? "product" : "products"} · sorted by price
      </p>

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
