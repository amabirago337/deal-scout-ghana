// REST: /api/alerts
//   GET    — list current user's alerts
//   POST   — create an alert { product_id, target_price_ghs }
//   DELETE — remove an alert ?id=...
//
// Auth: requires Authorization: Bearer <user_jwt>. RLS enforces user scoping.
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";

const createSchema = z.object({
  product_id: z.string().uuid(),
  target_price_ghs: z.number().positive().max(10_000_000),
});

function userClient(token: string) {
  return createClient<Database>(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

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

export const Route = createFileRoute("/api/alerts")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = readToken(request);
        if (!token) return jsonResponse({ error: "unauthorized" }, 401);
        const sb = userClient(token);
        const { data, error } = await sb
          .from("price_alerts")
          .select("id, product_id, target_price_ghs, active, created_at, last_notified_at")
          .order("created_at", { ascending: false });
        if (error) return jsonResponse({ error: error.message }, 400);
        return jsonResponse({ alerts: data });
      },
      POST: async ({ request }) => {
        const token = readToken(request);
        if (!token) return jsonResponse({ error: "unauthorized" }, 401);
        const body = await request.json().catch(() => null);
        const parsed = createSchema.safeParse(body);
        if (!parsed.success) return jsonResponse({ error: "invalid_body", issues: parsed.error.issues }, 400);

        const sb = userClient(token);
        const { data: userInfo } = await sb.auth.getUser();
        const userId = userInfo.user?.id;
        if (!userId) return jsonResponse({ error: "unauthorized" }, 401);

        const { data, error } = await sb
          .from("price_alerts")
          .insert({
            user_id: userId,
            product_id: parsed.data.product_id,
            target_price_ghs: parsed.data.target_price_ghs,
            active: true,
          })
          .select()
          .single();
        if (error) return jsonResponse({ error: error.message }, 400);
        return jsonResponse({ alert: data }, 201);
      },
      DELETE: async ({ request }) => {
        const token = readToken(request);
        if (!token) return jsonResponse({ error: "unauthorized" }, 401);
        const url = new URL(request.url);
        const id = url.searchParams.get("id");
        if (!id) return jsonResponse({ error: "missing_id" }, 400);
        const sb = userClient(token);
        const { error } = await sb.from("price_alerts").delete().eq("id", id);
        if (error) return jsonResponse({ error: error.message }, 400);
        return jsonResponse({ success: true });
      },
    },
  },
});
