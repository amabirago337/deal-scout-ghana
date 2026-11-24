// Server-only helpers for admin endpoints.
// - requireAdmin: validates JWT + admin role using a user-scoped Supabase client.
// - requireCsrf: same-origin check. Bearer-auth APIs are CSRF-resistant by design
//   (browsers do not auto-attach Authorization on cross-site requests), so a
//   matching Origin/Referer is sufficient and removes the brittle token dance.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database as GeneratedDatabase } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export function jsonResponse(data: unknown, status = 200, extraHeaders: HeadersInit = {}) {
  const headers = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store" });
  new Headers(extraHeaders).forEach((v, k) => headers.append(k, v));
  return new Response(JSON.stringify(data), { status, headers });
}

function readBearer(req: Request): string | null {
  const h = req.headers.get("authorization");
  if (!h?.toLowerCase().startsWith("bearer ")) return null;
  return h.slice(7).trim() || null;
}

type Database = GeneratedDatabase & {
  public: {
    Functions: {
      admin_list_users: {
        Args: { page_offset: number; page_limit: number; email_query: string };
        Returns: { rows: unknown[]; total: number };
      };
      admin_dashboard_alerts: {
        Args: Record<PropertyKey, never>;
        Returns: { active: number; recent: unknown[] };
      };
    };
  };
};

export type AdminContext = {
  userId: string;
  email: string | null;
  db: SupabaseClient<Database>;
};

/**
 * Validate the bearer token and that the caller has the admin role.
 * Uses a user-scoped Supabase client so RLS / has_role() reflect the actual caller,
 * and returns the same client for queries governed by the caller's permissions.
 */
export async function requireAdmin(request: Request): Promise<
  { ok: true; ctx: AdminContext } | { ok: false; response: Response }
> {
  const token = readBearer(request);
  if (!token) return { ok: false, response: jsonResponse({ error: "unauthorized" }, 401) };

  const userClient = createClient<Database>(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_PUBLISHABLE_KEY!,
    {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    }
  );

  const { data: u, error: uErr } = await userClient.auth.getUser();
  if (uErr || !u.user) return { ok: false, response: jsonResponse({ error: "unauthorized" }, 401) };

  const { data: isAdmin, error: rErr } = await userClient.rpc("has_role", {
    _user_id: u.user.id,
    _role: "admin",
  });
  if (rErr || !isAdmin) {
    return { ok: false, response: jsonResponse({ error: "forbidden" }, 403) };
  }

  return { ok: true, ctx: { userId: u.user.id, email: u.user.email ?? null, db: userClient } };
}

/**
 * CSRF check for unsafe methods. Admin writes must be sent by our browser
 * helper with a non-simple custom header plus Bearer JWT. Cross-site forms
 * cannot send either, and cross-site fetches with this header require CORS.
 */
export function requireCsrf(request: Request): Response | null {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return null;
  if (request.headers.get("x-pricewise-admin-request") === "1") return null;

  const reqOrigin = new URL(request.url).origin;
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  if (origin) {
    if (origin === reqOrigin) return null;
    return jsonResponse({ error: "csrf_failed" }, 403);
  }
  if (referer) {
    try {
      if (new URL(referer).origin === reqOrigin) return null;
    } catch {
      // fallthrough
    }
    return jsonResponse({ error: "csrf_failed" }, 403);
  }
  // No Origin or Referer at all: a custom-header (Authorization) cross-site
  // request would have triggered a preflight, so we accept here. Same-origin
  // fetches in modern browsers always send Origin on POST anyway.
  return null;
}

/** Backwards-compatible no-op kept so existing callers compile. */
export async function withCsrfToken(_request: Request, response: Response, _ctx: AdminContext): Promise<Response> {
  return response;
}

/** Convenience: gate a handler with admin auth + same-origin CSRF check. */
export async function guardAdmin(
  request: Request,
  handler: (ctx: AdminContext) => Promise<Response>,
): Promise<Response> {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const csrfFail = requireCsrf(request);
  if (csrfFail) return csrfFail;
  return handler(auth.ctx);
}

export { supabaseAdmin };
