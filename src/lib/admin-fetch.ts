import { supabase } from "@/integrations/supabase/client";

const CSRF_COOKIE = "pw_csrf";
const CSRF_HEADER = "x-csrf-token";
let csrfToken: string | null = null;

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  for (const part of document.cookie.split(/;\s*/)) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq) === name) return decodeURIComponent(part.slice(eq + 1));
  }
  return null;
}

function currentCsrfToken(): string | null {
  const token = csrfToken ?? readCookie(CSRF_COOKIE);
  return token?.startsWith("v1.") ? token : null;
}

async function seedCsrfToken(authToken: string): Promise<string | null> {
  const res = await fetch("/api/admin/dashboard", {
    credentials: "same-origin",
    headers: { Authorization: `Bearer ${authToken}` },
  });
  const next = res.headers.get(CSRF_HEADER);
  if (next) csrfToken = next;
  return currentCsrfToken();
}

function isUnsafeMethod(method: string): boolean {
  return !["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase());
}

export async function adminFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) throw new Error("Not signed in");
  const method = init?.method ?? "GET";
  const csrf = currentCsrfToken() ?? (isUnsafeMethod(method) ? await seedCsrfToken(token) : null);
  const doFetch = (csrfValue: string | null) => fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(csrfValue ? { [CSRF_HEADER]: csrfValue } : {}),
      ...(init?.headers ?? {}),
    },
  });
  let res = await doFetch(csrf);
  const nextCsrf = res.headers.get(CSRF_HEADER);
  if (nextCsrf) csrfToken = nextCsrf;
  let json = await res.json().catch(() => ({}));
  if (!res.ok && isUnsafeMethod(method) && (json as { error?: string }).error === "csrf_failed") {
    const fresh = await seedCsrfToken(token);
    res = await doFetch(fresh);
    const retryCsrf = res.headers.get(CSRF_HEADER);
    if (retryCsrf) csrfToken = retryCsrf;
    json = await res.json().catch(() => ({}));
  }
  if (!res.ok) throw new Error((json as { error?: string }).error ?? `HTTP ${res.status}`);
  return json as T;
}
