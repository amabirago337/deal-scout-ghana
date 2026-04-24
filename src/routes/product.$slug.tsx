import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/product/$slug")({
  component: ProductPage,
  head: ({ params }) => ({
    meta: [{ title: `${params.slug} — PriceWise GH` }],
  }),
});

function ProductPage() {
  const { slug } = Route.useParams();
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold">{slug}</h1>
      <p className="mt-2 text-muted-foreground">Product detail page with vendor comparison and price history — coming in the next build phase.</p>
    </div>
  );
}
