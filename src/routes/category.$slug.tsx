import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/category/$slug")({
  component: CategoryPage,
  head: ({ params }) => ({
    meta: [{ title: `${params.slug.charAt(0).toUpperCase()}${params.slug.slice(1)} — PriceWise GH` }],
  }),
});

function CategoryPage() {
  const { slug } = Route.useParams();
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold capitalize">{slug}</h1>
      <p className="mt-2 text-muted-foreground">Browse all {slug} on PriceWise GH.</p>
      <p className="mt-6 text-sm text-muted-foreground">Category grid — coming in the next build phase.</p>
    </div>
  );
}
