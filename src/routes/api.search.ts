// REST: GET /api/search?q=...&category=...&brand=...&location=...&min=...&max=...&sort=...&attrs=<json>
// Returns JSON SearchResults.
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { searchProducts, type SearchParams } from "@/lib/api.server";

const querySchema = z.object({
  q: z.string().max(200).optional().default(""),
  category: z.string().max(40).optional().default(""),
  brand: z.string().max(80).optional().default(""),
  location: z.string().max(40).optional().default(""),
  min: z.coerce.number().min(0).max(1_000_000).optional().default(0),
  max: z.coerce.number().min(0).max(1_000_000).optional().default(0),
  sort: z.enum(["relevance", "price_asc", "price_desc", "discount"]).optional().default("relevance"),
  attrs: z.string().max(1000).optional(),
});

export const Route = createFileRoute("/api/search")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const parsed = querySchema.safeParse(Object.fromEntries(url.searchParams));
        if (!parsed.success) {
          return new Response(JSON.stringify({ error: "invalid_query", issues: parsed.error.issues }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }
        let attrs: Record<string, string> = {};
        if (parsed.data.attrs) {
          try {
            const obj = JSON.parse(parsed.data.attrs);
            if (obj && typeof obj === "object") {
              for (const [k, v] of Object.entries(obj)) {
                if (typeof v === "string" && k.length <= 40 && v.length <= 80) attrs[k] = v;
              }
            }
          } catch {
            attrs = {};
          }
        }
        const { attrs: _drop, ...rest } = parsed.data;
        void _drop;
        const results = await searchProducts({ ...rest, attrs } as SearchParams);
        return new Response(JSON.stringify(results), {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=30, stale-while-revalidate=120",
          },
        });
      },
    },
  },
});
