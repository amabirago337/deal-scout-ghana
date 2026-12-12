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
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Unable to complete your request");
  return result as T;
}
