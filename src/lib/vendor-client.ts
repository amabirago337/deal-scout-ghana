import { supabase } from "@/integrations/supabase/client";
export async function vendorFetch<T>(query = "", input?: unknown): Promise<T> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("Sign in required");
  const response = await fetch(`/api/vendor${query}`, {
    method: input ? "POST" : "GET",
    cache: "no-store",
    credentials: "same-origin",
    headers: {
      Authorization: `Bearer ${data.session.access_token}`,
      "Content-Type": "application/json",
      "X-DealScout-Vendor-Request": "1",
    },
    ...(input ? { body: JSON.stringify(input) } : {}),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(result?.issues?.[0] || result?.error || "Unable to complete your request");
  if (result === null) throw new Error("Unable to complete your request. Please try again.");
  return result as T;
}
