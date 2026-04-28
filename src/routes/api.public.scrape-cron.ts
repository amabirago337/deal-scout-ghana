// POST /api/public/scrape-cron — bearer = SUPABASE_SERVICE_ROLE_KEY
// Called by pg_cron on a schedule to scrape all enabled targets.
import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "node:crypto";
import { runScrape } from "@/lib/scrape-runner.server";

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length || ab.length === 0) return false;
  return timingSafeEqual(ab, bb);
}
function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

export const Route = createFileRoute("/api/public/scrape-cron")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const expected = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!expected) return jsonResponse({ error: "server_misconfigured" }, 500);
        const h = request.headers.get("authorization") ?? "";
        const provided = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
        if (!safeEqual(provided, expected)) return jsonResponse({ error: "unauthorized" }, 401);

        try {
          const summary = await runScrape();
          return jsonResponse({ success: true, summary, ranAt: new Date().toISOString() });
        } catch (e) {
          console.error("scrape-cron failed:", e);
          return jsonResponse({ error: (e as Error).message }, 500);
        }
      },
    },
  },
});
