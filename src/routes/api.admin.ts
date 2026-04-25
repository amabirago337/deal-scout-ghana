// REST: /api/admin
//   GET  — status (admin counts, bearer presence, last recompute, scored count)
//   POST — { action: "claim_first_admin" | "rotate_bearer" | "trigger_recompute" | "promote", email? }
//
// Auth: Authorization: Bearer <user_jwt>. Admin actions check role via has_role().
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { randomBytes } from "node:crypto";
import { z } from "zod";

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

async function getUserId(token: string): Promise<string | null> {
  const sb = userClient(token);
  const { data, error } = await sb.auth.getUser();
  if (error || !data.user) return null;
  return data.user.id;
}

async function isAdmin(userId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("id")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  return !error && Boolean(data);
}

async function buildStatus() {
  const { count: adminCount } = await supabaseAdmin
    .from("user_roles")
    .select("id", { count: "exact", head: true })
    .eq("role", "admin");

  const { data: settings } = await supabaseAdmin
    .from("app_settings")
    .select("recompute_bearer, updated_at")
    .eq("id", true)
    .maybeSingle();

  const { data: latest } = await supabaseAdmin
    .from("deal_scores")
    .select("updated_at")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { count: scoredCount } = await supabaseAdmin
    .from("deal_scores")
    .select("product_id", { count: "exact", head: true });

  return {
    adminCount: adminCount ?? 0,
    bearerConfigured: Boolean(settings?.recompute_bearer && settings.recompute_bearer.length > 16),
    bearerUpdatedAt: settings?.updated_at ?? null,
    lastRecomputeAt: latest?.updated_at ?? null,
    scoredProducts: scoredCount ?? 0,
    cronSchedule: "0 * * * * (hourly UTC)",
  };
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("claim_first_admin") }),
  z.object({ action: z.literal("rotate_bearer") }),
  z.object({ action: z.literal("trigger_recompute") }),
  z.object({ action: z.literal("promote"), email: z.string().email() }),
]);

export const Route = createFileRoute("/api/admin")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = readToken(request);
        if (!token) return jsonResponse({ error: "unauthorized" }, 401);
        const userId = await getUserId(token);
        if (!userId) return jsonResponse({ error: "unauthorized" }, 401);

        const status = await buildStatus();
        const admin = await isAdmin(userId);
        return jsonResponse({ ...status, isAdmin: admin });
      },
      POST: async ({ request }) => {
        const token = readToken(request);
        if (!token) return jsonResponse({ error: "unauthorized" }, 401);
        const userId = await getUserId(token);
        if (!userId) return jsonResponse({ error: "unauthorized" }, 401);

        const body = await request.json().catch(() => null);
        const parsed = actionSchema.safeParse(body);
        if (!parsed.success) return jsonResponse({ error: "invalid_body" }, 400);

        const payload = parsed.data;

        if (payload.action === "claim_first_admin") {
          const { count } = await supabaseAdmin
            .from("user_roles")
            .select("id", { count: "exact", head: true })
            .eq("role", "admin");
          if ((count ?? 0) > 0) return jsonResponse({ error: "admin_already_exists" }, 409);
          const { error } = await supabaseAdmin
            .from("user_roles")
            .insert({ user_id: userId, role: "admin" });
          if (error) return jsonResponse({ error: error.message }, 400);
          return jsonResponse({ success: true });
        }

        // Remaining actions are admin-only.
        if (!(await isAdmin(userId))) return jsonResponse({ error: "forbidden" }, 403);

        if (payload.action === "rotate_bearer") {
          const newBearer = randomBytes(32).toString("hex");
          const { error } = await supabaseAdmin
            .from("app_settings")
            .update({ recompute_bearer: newBearer, updated_at: new Date().toISOString() })
            .eq("id", true);
          if (error) return jsonResponse({ error: error.message }, 400);
          return jsonResponse({ success: true, rotatedAt: new Date().toISOString() });
        }

        if (payload.action === "trigger_recompute") {
          const { data, error } = await supabaseAdmin.rpc("recompute_deal_scores");
          if (error) return jsonResponse({ error: error.message }, 500);
          return jsonResponse({ success: true, processed: data, ranAt: new Date().toISOString() });
        }

        if (payload.action === "promote") {
          const { data: list, error: listErr } = await supabaseAdmin.auth.admin.listUsers();
          if (listErr) return jsonResponse({ error: listErr.message }, 500);
          const email = payload.email.toLowerCase();
          const target = list.users.find((u) => u.email?.toLowerCase() === email);
          if (!target) return jsonResponse({ error: "user_not_found" }, 404);
          const { error } = await supabaseAdmin
            .from("user_roles")
            .upsert({ user_id: target.id, role: "admin" }, { onConflict: "user_id,role" });
          if (error) return jsonResponse({ error: error.message }, 400);
          return jsonResponse({ success: true, userId: target.id });
        }

        return jsonResponse({ error: "unknown_action" }, 400);
      },
    },
  },
});
