import { createFileRoute } from "@tanstack/react-router";
import { VendorPortal } from "@/components/vendor-portal";
export const Route = createFileRoute("/vendor")({
  component: VendorPortal,
  head: () => ({
    meta: [
      { title: "Sell on Deal Scout — Vendor portal" },
      {
        name: "description",
        content:
          "Claim your business, register as a vendor and manage your offers on Deal Scout Ghana.",
      },
      { property: "og:title", content: "Sell on Deal Scout" },
      { property: "og:description", content: "Manage your business and product offers in Ghana." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex,follow" },
    ],
  }),
});
