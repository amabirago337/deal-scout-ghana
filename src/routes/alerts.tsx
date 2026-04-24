import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/alerts")({
  component: AlertsPage,
  head: () => ({ meta: [{ title: "Price Alerts — PriceWise GH" }] }),
});

function AlertsPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold">Your Price Alerts</h1>
      <p className="mt-2 text-muted-foreground">Sign in and track products to get notified when prices drop.</p>
      <p className="mt-6 text-sm text-muted-foreground">Alerts management — coming in the next build phase.</p>
    </div>
  );
}
