// POST /api/admin/scrape/review — approve/reject a needs_review run
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { z } from "zod";

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}
async function requireAdmin(token: string): Promise<boolean> {
  const sb = createClient<Database>(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: u } = await sb.auth.getUser();
  if (!u.user) return false;
  const { data } = await supabaseAdmin.from("user_roles").select("id").eq("user_id", u.user.id).eq("role", "admin").maybeSingle();
  return Boolean(data);
}

const bodySchema = z.object({
  runId: z.string().uuid(),
  action: z.enum(["approve", "reject"]),
});

export const Route = createFileRoute("/api/admin/scrape/review")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const h = request.headers.get("authorization");
        const token = h?.startsWith("Bearer ") ? h.slice(7).trim() : "";
        if (!token) return jsonResponse({ error: "unauthorized" }, 401);
        if (!(await requireAdmin(token))) return jsonResponse({ error: "forbidden" }, 403);

        const body = await request.json().catch(() => ({}));
        const parsed = bodySchema.safeParse(body);
        if (!parsed.success) return jsonResponse({ error: "invalid_body" }, 400);

        const { runId, action } = parsed.data;
        const { data: run, error: runErr } = await supabaseAdmin
          .from("scrape_runs").select("*").eq("id", runId).maybeSingle();
        if (runErr || !run) return jsonResponse({ error: "run_not_found" }, 404);
        if (run.status !== "needs_review") return jsonResponse({ error: "not_pending_review" }, 400);

        if (action === "approve" && run.new_price_ghs != null) {
          const { error: upErr } = await supabaseAdmin.from("prices").update({
            price_ghs: run.new_price_ghs,
            in_stock: run.new_in_stock ?? true,
            ...(run.new_product_url ? { product_url: run.new_product_url } : {}),
          }).eq("product_id", run.product_id).eq("vendor_id", run.vendor_id);
          if (upErr) return jsonResponse({ error: upErr.message }, 400);
          await supabaseAdmin.from("scrape_runs").update({ status: "success", applied: true }).eq("id", runId);
          try { await supabaseAdmin.rpc("recompute_deal_scores"); } catch { /* ignore */ }
          return jsonResponse({ success: true, applied: true });
        }
        // reject
        await supabaseAdmin.from("scrape_runs").update({ status: "skipped", applied: false }).eq("id", runId);
        return jsonResponse({ success: true, applied: false });
      },
    },
  },
});
