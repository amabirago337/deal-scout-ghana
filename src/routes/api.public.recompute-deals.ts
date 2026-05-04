// Cron endpoint: POST /api/public/recompute-deals
//
// Auth: requires `Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>`.
// The service-role key is already provisioned by Lovable Cloud, so neither
// the operator nor the cron job needs an extra secret.
//
// Triggers public.recompute_deal_scores() and returns the updated row count.
import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "node:crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { cacheDelete, CACHE_KEYS } from "@/lib/edge-cache.server";

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length || ab.length === 0) return false;
  return timingSafeEqual(ab, bb);
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export const Route = createFileRoute("/api/public/recompute-deals")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const expected = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!expected) {
          console.error("SUPABASE_SERVICE_ROLE_KEY missing in env");
          return jsonResponse({ error: "server_misconfigured" }, 500);
        }

        const header = request.headers.get("authorization") ?? "";
        const provided = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
        if (!safeEqual(provided, expected)) {
          return jsonResponse({ error: "unauthorized" }, 401);
        }

        const { data, error } = await supabaseAdmin.rpc("recompute_deal_scores");
        if (error) {
          console.error("recompute_deal_scores failed:", error);
          return jsonResponse({ error: error.message }, 500);
        }

        // Invalidate cached homepage payload so fresh deals show up immediately
        await cacheDelete(CACHE_KEYS.homeData).catch(() => {});

        return jsonResponse({
          success: true,
          processed: data,
          ranAt: new Date().toISOString(),
        });
      },
    },
  },
});
