// Server functions powering the /admin route.
// All functions require an authenticated user; admin-only mutations check
// the `admin` role via the public.has_role() helper.
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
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

async function requireUser(token: string | null) {
  if (!token) throw new Error("unauthorized");
  const sb = userClient(token);
  const { data, error } = await sb.auth.getUser();
  if (error || !data.user) throw new Error("unauthorized");
  return { user: data.user, sb };
}

function readToken(): string | null {
  const h = getRequestHeader("authorization");
  if (!h?.startsWith("Bearer ")) return null;
  return h.slice("Bearer ".length).trim() || null;
}

// ---- Status: cron job + admin counts + last recompute timestamp -----------

export const getAdminStatus = createServerFn({ method: "GET" }).handler(async () => {
  const token = readToken();
  await requireUser(token);

  // Count admins (service-role; bypass RLS)
  const { count: adminCount } = await supabaseAdmin
    .from("user_roles")
    .select("id", { count: "exact", head: true })
    .eq("role", "admin");

  // Bearer presence (don't reveal value)
  const { data: settings } = await supabaseAdmin
    .from("app_settings")
    .select("recompute_bearer, updated_at")
    .eq("id", true)
    .maybeSingle();

  // Latest deal_scores update
  const { data: latest } = await supabaseAdmin
    .from("deal_scores")
    .select("updated_at")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // Count rows in deal_scores
  const { count: scoredCount } = await supabaseAdmin
    .from("deal_scores")
    .select("product_id", { count: "exact", head: true });

  return {
    adminCount: adminCount ?? 0,
    bearerConfigured: Boolean(settings?.recompute_bearer && settings.recompute_bearer.length > 16),
    bearerUpdatedAt: settings?.updated_at ?? null,
    lastRecomputeAt: latest?.updated_at ?? null,
    scoredProducts: scoredCount ?? 0,
    cronSchedule: "0 * * * * (hourly)",
  };
});

// ---- Bootstrap: first signed-in user can claim admin if none exist --------

export const claimFirstAdmin = createServerFn({ method: "POST" }).handler(async () => {
  const token = readToken();
  const { user } = await requireUser(token);

  const { count } = await supabaseAdmin
    .from("user_roles")
    .select("id", { count: "exact", head: true })
    .eq("role", "admin");

  if ((count ?? 0) > 0) {
    throw new Error("admin_already_exists");
  }

  const { error } = await supabaseAdmin
    .from("user_roles")
    .insert({ user_id: user.id, role: "admin" });
  if (error) throw new Error(error.message);

  return { success: true };
});

// ---- Admin-only: rotate bearer & trigger recompute ------------------------

async function requireAdmin(token: string | null) {
  const { user, sb } = await requireUser(token);
  const { data, error } = await sb.rpc("has_role", { _user_id: user.id, _role: "admin" });
  if (error || !data) throw new Error("forbidden");
  return user;
}

export const rotateBearer = createServerFn({ method: "POST" }).handler(async () => {
  const token = readToken();
  await requireAdmin(token);

  const newBearer = randomBytes(32).toString("hex");
  const { error } = await supabaseAdmin
    .from("app_settings")
    .update({ recompute_bearer: newBearer, updated_at: new Date().toISOString() })
    .eq("id", true);
  if (error) throw new Error(error.message);

  return { success: true, length: newBearer.length, rotatedAt: new Date().toISOString() };
});

export const triggerRecompute = createServerFn({ method: "POST" }).handler(async () => {
  const token = readToken();
  await requireAdmin(token);

  // Run directly via service role — no HTTP roundtrip needed for manual runs.
  const { data, error } = await supabaseAdmin.rpc("recompute_deal_scores");
  if (error) throw new Error(error.message);
  return { success: true, processed: data, ranAt: new Date().toISOString() };
});

const promoteSchema = z.object({ email: z.string().email() });

export const promoteToAdmin = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => promoteSchema.parse(d))
  .handler(async ({ data }) => {
    const token = readToken();
    await requireAdmin(token);

    // Find user by email via auth admin API
    const { data: list, error: listErr } = await supabaseAdmin.auth.admin.listUsers();
    if (listErr) throw new Error(listErr.message);
    const target = list.users.find((u) => u.email?.toLowerCase() === data.email.toLowerCase());
    if (!target) throw new Error("user_not_found");

    const { error } = await supabaseAdmin
      .from("user_roles")
      .upsert({ user_id: target.id, role: "admin" }, { onConflict: "user_id,role" });
    if (error) throw new Error(error.message);

    return { success: true, userId: target.id };
  });
