// POST /api/admin/scrape/run — admin-only manual scrape trigger
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { runScrape } from "@/lib/scrape-runner.server";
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
  targetIds: z.array(z.string().uuid()).max(500).optional(),
  vendorId: z.string().uuid().optional(),
  productId: z.string().uuid().optional(),
});

export const Route = createFileRoute("/api/admin/scrape/run")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const h = request.headers.get("authorization");
        const token = h?.startsWith("Bearer ") ? h.slice(7).trim() : "";
        if (!token) return jsonResponse({ error: "unauthorized" }, 401);
        if (!(await requireAdmin(token))) return jsonResponse({ error: "forbidden" }, 403);

        const body = await request.json().catch(() => ({}));
        const parsed = bodySchema.safeParse(body);
        if (!parsed.success) return jsonResponse({ error: "invalid_body", details: parsed.error.flatten() }, 400);

        try {
          const summary = await runScrape(parsed.data);
          return jsonResponse({ success: true, summary });
        } catch (e) {
          console.error("scrape.run failed:", e);
          return jsonResponse({ error: (e as Error).message }, 500);
        }
      },
    },
  },
});
