// Cron endpoint: POST /api/public/recompute-deals
// Protected by HMAC: callers must send `x-recompute-signature` containing
//   hex(hmac_sha256(secret, raw_body)).
// Triggers public.recompute_deal_scores() and returns the row count.
import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "node:crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

function constantTimeEquals(a: string, b: string): boolean {
  const ab = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  if (ab.length !== bb.length || ab.length === 0) return false;
  return timingSafeEqual(ab, bb);
}

export const Route = createFileRoute("/api/public/recompute-deals")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env.RECOMPUTE_DEALS_SECRET;
        if (!secret) {
          console.error("RECOMPUTE_DEALS_SECRET not configured");
          return new Response(JSON.stringify({ error: "server_misconfigured" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }

        const body = await request.text();
        const provided = request.headers.get("x-recompute-signature") ?? "";
        const expected = createHmac("sha256", secret).update(body).digest("hex");
        if (!constantTimeEquals(provided, expected)) {
          return new Response(JSON.stringify({ error: "invalid_signature" }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          });
        }

        const { data, error } = await supabaseAdmin.rpc("recompute_deal_scores");
        if (error) {
          console.error("recompute_deal_scores failed:", error);
          return new Response(JSON.stringify({ error: error.message }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }

        return new Response(
          JSON.stringify({ success: true, processed: data, ranAt: new Date().toISOString() }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      },
    },
  },
});
