// POST /api/admin/scrape/schedule — admin-only: schedule or unschedule the auto-scrape cron
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { z } from "zod";

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

const bodySchema = z.object({
  action: z.enum(["schedule", "unschedule", "status"]),
  schedule: z.string().min(1).max(100).optional(), // cron expr
});

export const Route = createFileRoute("/api/admin/scrape/schedule")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const h = request.headers.get("authorization");
        const token = h?.startsWith("Bearer ") ? h.slice(7).trim() : "";
        if (!token) return jsonResponse({ error: "unauthorized" }, 401);

        // Use the user's JWT so SECURITY DEFINER functions can verify has_role(auth.uid(), 'admin')
        const sb = createClient<Database>(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: u } = await sb.auth.getUser();
        if (!u.user) return jsonResponse({ error: "unauthorized" }, 401);
        const { data: roleRow } = await supabaseAdmin.from("user_roles").select("id").eq("user_id", u.user.id).eq("role", "admin").maybeSingle();
        if (!roleRow) return jsonResponse({ error: "forbidden" }, 403);

        const body = await request.json().catch(() => ({}));
        const parsed = bodySchema.safeParse(body);
        if (!parsed.success) return jsonResponse({ error: "invalid_body" }, 400);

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
        // schedule
        const projectId = process.env.SUPABASE_URL?.match(/https:\/\/([^.]+)\./)?.[1];
        const url = `https://project--e6511cb5-7225-4d68-80d2-9d597ada4f10.lovable.app/api/public/scrape-cron`;
        void projectId;
        const bearer = process.env.SUPABASE_SERVICE_ROLE_KEY!;
        const { data, error } = await sb.rpc("schedule_scrape_cron", {
          _url: url, _bearer: bearer, _schedule: parsed.data.schedule ?? "0 */6 * * *",
        });
        if (error) return jsonResponse({ error: error.message }, 500);
        return jsonResponse({ scheduled: data });
      },
    },
  },
});
