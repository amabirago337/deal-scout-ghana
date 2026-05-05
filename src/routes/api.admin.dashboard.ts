// REST: /api/admin/dashboard — aggregated analytics for the admin landing page.
// Auth: Bearer <user_jwt>; user must be admin (validated via has_role under user session).
import { createFileRoute } from "@tanstack/react-router";
import { jsonResponse, requireAdmin, supabaseAdmin, withCsrfToken } from "@/lib/admin-auth.server";

export const Route = createFileRoute("/api/admin/dashboard")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await requireAdmin(request);
        if (!auth.ok) return auth.response;

        const sb = supabaseAdmin;
        const since30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
        const since7 = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

        const [
          productsRes, vendorsRes, pricesRes, alertsActiveRes, clicks30Res, clicks7Res, profilesRes,
        ] = await Promise.all([
          sb.from("products").select("id", { count: "exact", head: true }),
          sb.from("vendors").select("id", { count: "exact", head: true }),
          sb.from("prices").select("id", { count: "exact", head: true }),
          sb.from("price_alerts").select("id", { count: "exact", head: true }).eq("active", true),
          sb.from("click_events").select("id", { count: "exact", head: true }).gte("created_at", since30),
          sb.from("click_events").select("id", { count: "exact", head: true }).gte("created_at", since7),
          sb.from("profiles").select("id", { count: "exact", head: true }),
        ]);

        const { data: labels } = await sb.from("deal_scores").select("label");
        const labelCounts: Record<string, number> = { great_deal: 0, fair: 0, overpriced: 0 };
        (labels ?? []).forEach((r) => { labelCounts[r.label] = (labelCounts[r.label] ?? 0) + 1; });

        const { data: topVendorClicks } = await sb
          .from("click_events").select("vendor_id").gte("created_at", since30);
        const vendorTally = new Map<string, number>();
        (topVendorClicks ?? []).forEach((c) => {
          vendorTally.set(c.vendor_id, (vendorTally.get(c.vendor_id) ?? 0) + 1);
        });
        const topVendorIds = Array.from(vendorTally.entries())
          .sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id]) => id);
        let topVendors: Array<{ id: string; name: string; clicks: number }> = [];
        if (topVendorIds.length > 0) {
          const { data: vendorRows } = await sb
            .from("vendors").select("id, name").in("id", topVendorIds);
          topVendors = (vendorRows ?? []).map((v) => ({
            id: v.id, name: v.name, clicks: vendorTally.get(v.id) ?? 0,
          })).sort((a, b) => b.clicks - a.clicks);
        }

        const since14 = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
        const { data: clicksDaily } = await sb
          .from("click_events").select("created_at").gte("created_at", since14);
        const dailyMap = new Map<string, number>();
        for (let i = 13; i >= 0; i--) {
          const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
          dailyMap.set(d, 0);
        }
        (clicksDaily ?? []).forEach((c) => {
          const d = c.created_at.slice(0, 10);
          if (dailyMap.has(d)) dailyMap.set(d, (dailyMap.get(d) ?? 0) + 1);
        });
        const dailyClicks = Array.from(dailyMap.entries()).map(([date, count]) => ({ date, count }));

        const { data: recentAlerts } = await sb
          .from("price_alerts")
          .select("id, target_price_ghs, created_at, product_id, products(name, slug)")
          .order("created_at", { ascending: false }).limit(5);

        const { count: staleCount } = await sb
          .from("prices").select("id", { count: "exact", head: true })
          .lt("last_updated", since7);

        const { count: oosCount } = await sb
          .from("prices").select("id", { count: "exact", head: true })
          .eq("in_stock", false);

        const since24 = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const [lastRunRes, runs24Res, applied24Res, review24Res, failed24Res] = await Promise.all([
          sb.from("scrape_runs").select("started_at, status, applied").order("started_at", { ascending: false }).limit(1),
          sb.from("scrape_runs").select("id", { count: "exact", head: true }).gte("started_at", since24),
          sb.from("scrape_runs").select("id", { count: "exact", head: true }).gte("started_at", since24).eq("applied", true),
          sb.from("scrape_runs").select("id", { count: "exact", head: true }).gte("started_at", since24).eq("status", "needs_review"),
          sb.from("scrape_runs").select("id", { count: "exact", head: true }).gte("started_at", since24).eq("status", "failed"),
        ]);
        const lastRun = (lastRunRes.data ?? [])[0] ?? null;

        const res = jsonResponse({
          counts: {
            products: productsRes.count ?? 0,
            vendors: vendorsRes.count ?? 0,
            prices: pricesRes.count ?? 0,
            activeAlerts: alertsActiveRes.count ?? 0,
            clicks30d: clicks30Res.count ?? 0,
            clicks7d: clicks7Res.count ?? 0,
            users: profilesRes.count ?? 0,
            stalePrices: staleCount ?? 0,
            outOfStock: oosCount ?? 0,
          },
          labelCounts,
          topVendors,
          dailyClicks,
          recentAlerts: recentAlerts ?? [],
          scrape: {
            lastRunAt: lastRun?.started_at ?? null,
            lastStatus: lastRun?.status ?? null,
            runs24h: runs24Res.count ?? 0,
            applied24h: applied24Res.count ?? 0,
            needsReview24h: review24Res.count ?? 0,
            failed24h: failed24Res.count ?? 0,
          },
        });
        return withCsrfToken(request, res, auth.ctx);
      },
    },
  },
});
