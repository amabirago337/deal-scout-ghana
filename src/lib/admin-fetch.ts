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
  return csrfToken ?? readCookie(CSRF_COOKIE);
}

export async function adminFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) throw new Error("Not signed in");
  const csrf = currentCsrfToken();
  const res = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(csrf ? { [CSRF_HEADER]: csrf } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const nextCsrf = res.headers.get(CSRF_HEADER);
  if (nextCsrf) csrfToken = nextCsrf;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as { error?: string }).error ?? `HTTP ${res.status}`);
  return json as T;
}
