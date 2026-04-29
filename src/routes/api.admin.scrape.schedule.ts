// POST /api/admin/scrape/schedule — admin-only: schedule or unschedule the auto-scrape cron
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
import { guardAdmin, jsonResponse } from "@/lib/admin-auth.server";

const bodySchema = z.object({
  action: z.enum(["schedule", "unschedule", "status"]),
  schedule: z.string().min(1).max(100).optional(),
});

export const Route = createFileRoute("/api/admin/scrape/schedule")({
  server: {
    handlers: {
      POST: async ({ request }) =>
        guardAdmin(request, async () => {
          const body = await request.json().catch(() => ({}));
          const parsed = bodySchema.safeParse(body);
          if (!parsed.success) return jsonResponse({ error: "invalid_body" }, 400);

          // The cron RPCs are SECURITY DEFINER but check has_role(auth.uid(), 'admin'),
          // so we must call them under the user's session, not the service role.
          const h = request.headers.get("authorization");
          const token = h?.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : "";
          const sb = createClient<Database>(
            process.env.SUPABASE_URL!,
            process.env.SUPABASE_PUBLISHABLE_KEY!,
            {
              global: { headers: { Authorization: `Bearer ${token}` } },
              auth: { persistSession: false, autoRefreshToken: false },
            }
          );

          if (parsed.data.action === "status") {
            const { data, error } = await sb.rpc("scrape_cron_status");
            if (error) return jsonResponse({ error: error.message }, 500);
            return jsonResponse({ rows: data ?? [] });
          }
          if (parsed.data.action === "unschedule") {
            const { data, error } = await sb.rpc("unschedule_scrape_cron");
            if (error) return jsonResponse({ error: error.message }, 500);
            return jsonResponse({ unscheduled: data });
          }
          const url = `https://project--e6511cb5-7225-4d68-80d2-9d597ada4f10.lovable.app/api/public/scrape-cron`;
          const bearer = process.env.SUPABASE_SERVICE_ROLE_KEY!;
          const { data, error } = await sb.rpc("schedule_scrape_cron", {
            _url: url, _bearer: bearer, _schedule: parsed.data.schedule ?? "0 */6 * * *",
          });
          if (error) return jsonResponse({ error: error.message }, 500);
          return jsonResponse({ scheduled: data });
        }),
    },
  },
});
