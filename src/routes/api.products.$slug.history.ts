// REST: GET /api/products/:slug/history?days=30
// Returns daily-low price points for a product, suitable for rendering a chart.
import { createFileRoute } from "@tanstack/react-router";
import { supabasePublic } from "@/integrations/supabase/public.server";

export const Route = createFileRoute("/api/products/$slug/history")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const slug = params.slug;
        if (!slug || slug.length > 200) {
          return Response.json({ error: "invalid_slug" }, { status: 400 });
        }
        const url = new URL(request.url);
        const daysRaw = Number(url.searchParams.get("days") ?? "30");
        const days = Number.isFinite(daysRaw) ? Math.min(365, Math.max(1, Math.floor(daysRaw))) : 30;

        const sb = supabasePublic;
        const { data: product } = await sb
          .from("products")
          .select("id, slug, name")
          .eq("slug", slug)
          .maybeSingle();
        if (!product) return Response.json({ error: "not_found" }, { status: 404 });

        const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
        const { data: rows, error } = await sb
          .from("price_history")
          .select("price_ghs, recorded_at, vendor_id")
          .eq("product_id", product.id)
          .gte("recorded_at", since)
          .order("recorded_at", { ascending: true });
        if (error) return Response.json({ error: error.message }, { status: 500 });

        // Reduce to daily-low points across all vendors
        const byDay = new Map<string, number>();
        for (const r of rows ?? []) {
          const day = new Date(r.recorded_at).toISOString().slice(0, 10);
          const price = Number(r.price_ghs);
          const cur = byDay.get(day);
          if (cur === undefined || price < cur) byDay.set(day, price);
        }
        const series = Array.from(byDay.entries())
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([date, price]) => ({ date, price }));

        const prices = series.map((p) => p.price);
        const stats = prices.length
          ? {
              min: Math.min(...prices),
              max: Math.max(...prices),
              avg: prices.reduce((s, n) => s + n, 0) / prices.length,
              points: series.length,
            }
          : { min: null, max: null, avg: null, points: 0 };

        return new Response(
          JSON.stringify({
            product: { id: product.id, slug: product.slug, name: product.name },
            days,
            series,
            stats,
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
            },
          }
        );
      },
    },
  },
});
