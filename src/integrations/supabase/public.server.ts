import { createClient } from "@supabase/supabase-js";
import type { Database } from "./types";

function createPublicClient() {
  const url = import.meta.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    throw new Error("Missing Supabase URL or publishable key.");
  }

  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

let client: ReturnType<typeof createPublicClient> | undefined;
export const supabasePublic = new Proxy({} as ReturnType<typeof createPublicClient>, {
  get(_, property, receiver) {
    client ??= createPublicClient();
    return Reflect.get(client, property, receiver);
  },
});
