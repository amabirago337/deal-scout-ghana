import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/deals")({
  component: DealsPage,
  head: () => ({ meta: [{ title: "Today's Deals — PriceWise GH" }] }),
});

function DealsPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold">Today&apos;s Deals</h1>
      <p className="mt-2 text-muted-foreground">Sorted by biggest discount.</p>
      <p className="mt-6 text-sm text-muted-foreground">Deals grid — coming in the next build phase.</p>
    </div>
  );
}
