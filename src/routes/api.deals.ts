// REST: GET /api/deals?category=all|phones|tvs|laptops|audio|appliances
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { getDeals } from "@/lib/api.server";

const querySchema = z.object({
  category: z.enum(["all", "phones", "tvs", "laptops", "audio", "appliances"]).optional().default("all"),
});

export const Route = createFileRoute("/api/deals")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const parsed = querySchema.safeParse(Object.fromEntries(url.searchParams));
        if (!parsed.success) {
          return new Response(JSON.stringify({ error: "invalid_query" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }
        const results = await getDeals(parsed.data);
        return new Response(JSON.stringify(results), {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
          },
        });
      },
    },
  },
});
