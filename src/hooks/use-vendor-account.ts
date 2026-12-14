import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// Vendor and moderation caches must never follow a different signed-in account.
export function useVendorAccount() {
  const cache = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    let revision = 0;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (!["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"].includes(event)) return;
      revision++;
      void cache.cancelQueries({ queryKey: ["vendor"] });
      cache.removeQueries({ queryKey: ["vendor"] });
      if (active) {
        setUser(session?.user ?? null);
        setReady(true);
      }
    });
    void supabase.auth
      .getUser()
      .then(({ data }) => {
        if (active && revision === 0) {
          setUser(data.user);
          setReady(true);
        }
      })
      .catch(() => {
        if (active && revision === 0) setReady(true);
      });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [cache]);
  async function refreshAccount() {
    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    setUser(data.user);
    await cache.invalidateQueries({ queryKey: ["vendor", data.user?.id] });
  }
  return { user, ready, refreshAccount };
}
