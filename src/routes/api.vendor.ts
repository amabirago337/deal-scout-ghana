import { createFileRoute } from "@tanstack/react-router";
import { vendorApi } from "@/lib/vendor-api.server";
export const Route = createFileRoute("/api/vendor")({
  server: {
    handlers: {
      GET: ({ request }) => vendorApi(request),
      POST: ({ request }) => vendorApi(request),
    },
  },
});
