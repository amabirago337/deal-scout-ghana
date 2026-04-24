import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/search")({
  component: SearchPage,
  validateSearch: (s: Record<string, unknown>) => ({ q: (s.q as string) ?? "" }),
  head: () => ({ meta: [{ title: "Search — PriceWise GH" }] }),
});

function SearchPage() {
  const { q } = Route.useSearch();
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold">Search results</h1>
      <p className="mt-2 text-muted-foreground">
        Query: <span className="text-foreground">{q || "(empty)"}</span>
      </p>
      <p className="mt-6 text-sm text-muted-foreground">Search results page — coming in the next build phase.</p>
    </div>
  );
}
