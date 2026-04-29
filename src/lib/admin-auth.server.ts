// Server-only helpers for admin endpoints.
// - requireAdmin: two-client pattern. Validates the JWT and the admin role via RLS-aware
//   has_role() RPC using a user-scoped client; uses the admin client only after auth passes.
// - requireCsrf: double-submit cookie CSRF check for unsafe methods.
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const CSRF_COOKIE = "pw_csrf";
export const CSRF_HEADER = "x-csrf-token";

export function jsonResponse(data: unknown, status = 200, extraHeaders: HeadersInit = {}) {
  const headers = new Headers({ "Content-Type": "application/json" });
  new Headers(extraHeaders).forEach((v, k) => headers.append(k, v));
  return new Response(JSON.stringify(data), { status, headers });
}

function readBearer(req: Request): string | null {
  const h = req.headers.get("authorization");
  if (!h?.toLowerCase().startsWith("bearer ")) return null;
  return h.slice(7).trim() || null;
}

function readCookie(req: Request, name: string): string | null {
  const raw = req.headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(/;\s*/)) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq) === name) return decodeURIComponent(part.slice(eq + 1));
  }
  return null;
}

export type AdminContext = { userId: string; email: string | null };

/**
 * Validate the bearer token and that the caller has the admin role.
 * Uses a user-scoped Supabase client so RLS / has_role() reflect the actual caller,
 * then returns an AdminContext that callers can use with supabaseAdmin for writes.
 */
export async function requireAdmin(request: Request): Promise<
  { ok: true; ctx: AdminContext } | { ok: false; response: Response }
> {
  const token = readBearer(request);
  if (!token) return { ok: false, response: jsonResponse({ error: "unauthorized" }, 401) };

  // Client 1: user context — validates JWT and RLS / has_role() as that user.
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

  // Use the SECURITY DEFINER has_role() RPC under the user's session for an authoritative check.
  const { data: isAdmin, error: rErr } = await userClient.rpc("has_role", {
    _user_id: u.user.id,
    _role: "admin",
  });
  if (rErr || !isAdmin) {
    return { ok: false, response: jsonResponse({ error: "forbidden" }, 403) };
  }

  return { ok: true, ctx: { userId: u.user.id, email: u.user.email ?? null } };
}

/**
 * Double-submit cookie CSRF check. Required on unsafe methods.
 * The browser only allows our origin's JS to read the cookie and echo it as a header,
 * so an attacker on another origin cannot forge a matching pair.
 */
export function requireCsrf(request: Request): Response | null {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return null;
  const cookie = readCookie(request, CSRF_COOKIE);
  const header = request.headers.get(CSRF_HEADER);
  if (!cookie || !header || cookie.length < 16 || cookie !== header) {
    return jsonResponse({ error: "csrf_failed" }, 403);
  }
  return null;
}

/** True if the response already sent a Set-Cookie for the CSRF cookie. */
function hasCsrfCookie(req: Request): boolean {
  return Boolean(readCookie(req, CSRF_COOKIE));
}

/** Generate a fresh CSRF token (URL-safe). */
function generateCsrfToken(): string {
  const buf = new Uint8Array(32);
  crypto.getRandomValues(buf);
  let s = "";
  for (const b of buf) s += b.toString(16).padStart(2, "0");
  return s;
}

/**
 * Wrap a response, adding a CSRF cookie if the request did not have one.
 * The cookie is readable by JS (no HttpOnly) — that's required for the
 * double-submit pattern. SameSite=Strict prevents cross-site sends.
 */
export function withCsrfCookie(request: Request, response: Response): Response {
  if (hasCsrfCookie(request)) return response;
  const token = generateCsrfToken();
  const cookie = `${CSRF_COOKIE}=${token}; Path=/; SameSite=Strict; Secure; Max-Age=${60 * 60 * 8}`;
  response.headers.append("Set-Cookie", cookie);
  return response;
}

/** Convenience: gate a handler with admin + CSRF, and seed the CSRF cookie for safe methods. */
export async function guardAdmin(
  request: Request,
  handler: (ctx: AdminContext) => Promise<Response>,
): Promise<Response> {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const csrfFail = requireCsrf(request);
  if (csrfFail) return csrfFail;
  const res = await handler(auth.ctx);
  return withCsrfCookie(request, res);
}

export { supabaseAdmin };
