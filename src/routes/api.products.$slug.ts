// REST: GET /api/products/:slug — public product detail with vendor offers.
import { createFileRoute } from "@tanstack/react-router";
import { supabasePublic } from "@/integrations/supabase/public.server";

export const Route = createFileRoute("/api/products/$slug")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const slug = params.slug;
        if (!slug || slug.length > 200) {
          return new Response(JSON.stringify({ error: "invalid_slug" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }
        const sb = supabasePublic;
        const { data: product } = await sb.from("products").select("*").eq("slug", slug).maybeSingle();
        if (!product) {
          return new Response(JSON.stringify({ error: "not_found" }), {
            status: 404,
            headers: { "Content-Type": "application/json" },
          });
        }
        const [pricesRes, dealRes] = await Promise.all([
          sb
            .from("prices")
            .select(
              "vendor_id, price_ghs, product_url, in_stock, last_updated, vendors(id, name, slug, location, trust_score)"
            )
            .eq("product_id", product.id)
            .order("price_ghs", { ascending: true }),
          sb.from("deal_scores").select("*").eq("product_id", product.id).maybeSingle(),
        ]);

        return new Response(
          JSON.stringify({
            product,
            offers: pricesRes.data ?? [],
            deal: dealRes.data ?? null,
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
            },
          }
        );
      },
    },
  },
});
