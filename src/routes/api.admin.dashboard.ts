// REST: /api/admin/dashboard — aggregated analytics for the admin landing page.
// Auth: Bearer <user_jwt>; user must be admin.
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function readToken(request: Request): string | null {
  const h = request.headers.get("authorization");
  if (!h?.startsWith("Bearer ")) return null;
  return h.slice("Bearer ".length).trim() || null;
}

async function requireAdmin(token: string): Promise<string | null> {
  const sb = createClient<Database>(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_PUBLISHABLE_KEY!,
    { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } }
  );
  const { data: u } = await sb.auth.getUser();
  if (!u.user) return null;
  const { data } = await supabaseAdmin
    .from("user_roles").select("id").eq("user_id", u.user.id).eq("role", "admin").maybeSingle();
  return data ? u.user.id : null;
}

export const Route = createFileRoute("/api/admin/dashboard")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = readToken(request);
        if (!token) return jsonResponse({ error: "unauthorized" }, 401);
        const uid = await requireAdmin(token);
        if (!uid) return jsonResponse({ error: "forbidden" }, 403);

        const sb = supabaseAdmin;
        const since30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
        const since7 = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

        // Counts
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

        // Deal label distribution
        const { data: labels } = await sb.from("deal_scores").select("label");
        const labelCounts: Record<string, number> = { great_deal: 0, fair: 0, overpriced: 0 };
        (labels ?? []).forEach((r) => { labelCounts[r.label] = (labelCounts[r.label] ?? 0) + 1; });

        // Top 10 vendors by clicks (30d)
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

        // Daily clicks (last 14 days)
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

        // Recent activity: last 5 alerts, last 5 products
        const { data: recentAlerts } = await sb
          .from("price_alerts")
          .select("id, target_price_ghs, created_at, product_id, products(name, slug)")
          .order("created_at", { ascending: false }).limit(5);

        // Stale prices (>7 days old)
        const { count: staleCount } = await sb
          .from("prices").select("id", { count: "exact", head: true })
          .lt("last_updated", since7);

        // Out-of-stock count
        const { count: oosCount } = await sb
          .from("prices").select("id", { count: "exact", head: true })
          .eq("in_stock", false);

        return jsonResponse({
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
        });
      },
    },
  },
});
