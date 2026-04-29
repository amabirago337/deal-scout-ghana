// POST /api/admin/scrape/review — approve/reject a needs_review run
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { guardAdmin, jsonResponse, supabaseAdmin } from "@/lib/admin-auth.server";

const bodySchema = z.object({
  runId: z.string().uuid(),
  action: z.enum(["approve", "reject"]),
});

export const Route = createFileRoute("/api/admin/scrape/review")({
  server: {
    handlers: {
      POST: async ({ request }) =>
        guardAdmin(request, async () => {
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
          await supabaseAdmin.from("scrape_runs").update({ status: "skipped", applied: false }).eq("id", runId);
          return jsonResponse({ success: true, applied: false });
        }),
    },
  },
});
