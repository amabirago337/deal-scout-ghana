// POST /api/admin/scrape/run — admin-only manual scrape trigger
import { createFileRoute } from "@tanstack/react-router";
import { runScrape } from "@/lib/scrape-runner.server";
import { z } from "zod";
import { guardAdmin, jsonResponse } from "@/lib/admin-auth.server";

const bodySchema = z.object({
  targetIds: z.array(z.string().uuid()).max(500).optional(),
  vendorId: z.string().uuid().optional(),
  productId: z.string().uuid().optional(),
});

export const Route = createFileRoute("/api/admin/scrape/run")({
  server: {
    handlers: {
      POST: async ({ request }) =>
        guardAdmin(request, async () => {
          const body = await request.json().catch(() => ({}));
          const parsed = bodySchema.safeParse(body);
          if (!parsed.success) return jsonResponse({ error: "invalid_body", details: parsed.error.flatten() }, 400);
          try {
            const summary = await runScrape(parsed.data);
            return jsonResponse({ success: true, summary });
          } catch (e) {
            console.error("scrape.run failed:", e);
            return jsonResponse({ error: (e as Error).message }, 500);
          }
        }),
    },
  },
});
