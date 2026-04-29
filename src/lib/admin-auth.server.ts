// Server-only helpers for admin endpoints.
// - requireAdmin: two-client pattern. Validates the JWT and the admin role via RLS-aware
//   has_role() RPC using a user-scoped client; uses the admin client only after auth passes.
// - requireCsrf: signed, user-bound CSRF check for unsafe methods.
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const CSRF_COOKIE = "pw_csrf";
export const CSRF_HEADER = "x-csrf-token";
const CSRF_TTL_MS = 8 * 60 * 60 * 1000;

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

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

async function signCsrf(input: string): Promise<string> {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("Missing server CSRF signing secret");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(input));
  return bytesToHex(new Uint8Array(signature));
}

async function createCsrfToken(ctx: AdminContext): Promise<string> {
  const expires = Date.now() + CSRF_TTL_MS;
  const nonce = generateCsrfToken();
  const signature = await signCsrf(`${ctx.userId}:${expires}:${nonce}`);
  return `v1.${expires}.${nonce}.${signature}`;
}

async function verifyCsrfToken(token: string | null, ctx: AdminContext): Promise<boolean> {
  if (!token) return false;
  const [version, expiresRaw, nonce, signature] = token.split(".");
  const expires = Number(expiresRaw);
  if (version !== "v1" || !Number.isFinite(expires) || !nonce || !signature) return false;
  if (expires < Date.now() || expires > Date.now() + CSRF_TTL_MS + 60_000) return false;
  const expected = await signCsrf(`${ctx.userId}:${expires}:${nonce}`);
  return constantTimeEqual(signature, expected);
}

/** Signed CSRF check. Required on unsafe methods and bound to the authenticated admin. */
export async function requireCsrf(request: Request, ctx: AdminContext): Promise<Response | null> {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return null;
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return jsonResponse({ error: "csrf_failed" }, 403);
  const header = request.headers.get(CSRF_HEADER);
  if (!(await verifyCsrfToken(header, ctx))) {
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
 * Wrap a response, adding a signed CSRF token header (and best-effort cookie) for safe methods.
 * The response header works reliably in embedded previews where strict cookies may be blocked.
 */
export async function withCsrfToken(request: Request, response: Response, ctx: AdminContext): Promise<Response> {
  const token = await createCsrfToken(ctx);
  response.headers.set(CSRF_HEADER, token);
  if (!hasCsrfCookie(request)) {
    const cookie = `${CSRF_COOKIE}=${token}; Path=/; SameSite=None; Secure; Max-Age=${60 * 60 * 8}`;
    response.headers.append("Set-Cookie", cookie);
  }
  return response;
}

/** Convenience: gate a handler with admin + CSRF, and seed the CSRF cookie for safe methods. */
export async function guardAdmin(
  request: Request,
  handler: (ctx: AdminContext) => Promise<Response>,
): Promise<Response> {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const csrfFail = await requireCsrf(request, auth.ctx);
  if (csrfFail) return csrfFail;
  const res = await handler(auth.ctx);
  return withCsrfToken(request, res, auth.ctx);
}

export { supabaseAdmin };
