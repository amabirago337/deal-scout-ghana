import { supabase } from "@/integrations/supabase/client";

const CSRF_COOKIE = "pw_csrf";
const CSRF_HEADER = "x-csrf-token";

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  for (const part of document.cookie.split(/;\s*/)) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq) === name) return decodeURIComponent(part.slice(eq + 1));
  }
  return null;
}

function generateToken(): string {
  const buf = new Uint8Array(32);
  crypto.getRandomValues(buf);
  let s = "";
  for (const b of buf) s += b.toString(16).padStart(2, "0");
  return s;
}

function ensureCsrfToken(): string {
  let t = readCookie(CSRF_COOKIE);
  if (!t || t.length < 16) {
    t = generateToken();
    if (typeof document !== "undefined") {
      // Match the server-set cookie attributes.
      document.cookie = `${CSRF_COOKIE}=${t}; Path=/; SameSite=Strict; Secure; Max-Age=${60 * 60 * 8}`;
    }
  }
  return t;
}

export async function adminFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) throw new Error("Not signed in");
  const csrf = ensureCsrfToken();
  const res = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      [CSRF_HEADER]: csrf,
      ...(init?.headers ?? {}),
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as { error?: string }).error ?? `HTTP ${res.status}`);
  return json as T;
}
