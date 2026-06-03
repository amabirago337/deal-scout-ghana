import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { Layers, ChevronRight } from "lucide-react";

type Cat = { id: string; slug: string; name: string; parent_id: string | null; sort_order: number };
type Group = { parent: Cat; children: Cat[]; productCount: number };

const getAllCategories = createServerFn({ method: "GET" }).handler(async (): Promise<{ groups: Group[]; orphans: Cat[] }> => {
  const sb = supabaseAdmin;
  const [{ data: cats }, { data: products }] = await Promise.all([
    sb.from("categories").select("id, slug, name, parent_id, sort_order").order("sort_order").order("name"),
    sb.from("products").select("category, categories"),
  ]);

  const list: Cat[] = (cats ?? []).map((c) => ({
    id: c.id, slug: c.slug, name: c.name, parent_id: c.parent_id ?? null, sort_order: c.sort_order ?? 0,
  }));

  // Per-slug product count (either primary category or in categories array)
  const counts = new Map<string, number>();
  (products ?? []).forEach((p) => {
    const slugs = new Set<string>();
    if (p.category) slugs.add(p.category);
    (p.categories ?? []).forEach((s) => slugs.add(s));
    slugs.forEach((s) => counts.set(s, (counts.get(s) ?? 0) + 1));
  });

  const parents = list.filter((c) => !c.parent_id);
  const groups: Group[] = parents.map((p) => {
    const children = list
      .filter((c) => c.parent_id === p.id)
      .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
    // Parent's total products = sum of own + descendants (unique by slug count is approximate)
    let total = counts.get(p.slug) ?? 0;
    children.forEach((c) => { total += counts.get(c.slug) ?? 0; });
    return { parent: p, children, productCount: total };
  });

  const orphans = list.filter((c) => c.parent_id && !list.find((x) => x.id === c.parent_id));

  return { groups, orphans };
});

export const Route = createFileRoute("/categories")({
  loader: () => getAllCategories(),
  component: CategoriesPage,
  head: () => ({
    meta: [
      { title: "All categories — PriceWise Ghana" },
      { name: "description", content: "Browse every category and subcategory tracked on PriceWise Ghana." },
    ],
  }),
});

function CategoriesPage() {
  const { groups, orphans } = Route.useLoaderData();

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <nav className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
        <Link to="/" className="hover:text-foreground">Home</Link>
        <span>/</span>
        <span className="text-foreground">Categories</span>
      </nav>
      <h1 className="flex items-center gap-2 text-3xl font-semibold tracking-tight sm:text-4xl">
        <Layers className="h-7 w-7 text-primary" /> All categories
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Browse every category and subcategory we track.
      </p>

      {groups.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-border bg-surface/30 p-12 text-center text-sm text-muted-foreground">
          No categories yet.
        </div>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {groups.map(({ parent, children, productCount }: Group) => (
            <div key={parent.id} className="rounded-xl border border-border bg-surface p-4 transition-colors hover:border-primary/40">
              <Link
                to="/category/$slug"
                params={{ slug: parent.slug }}
                className="group flex items-center justify-between"
              >
                <div>
                  <h2 className="text-lg font-semibold capitalize group-hover:text-primary">{parent.name}</h2>
                  <p className="tabular-nums mt-0.5 text-xs text-muted-foreground">{productCount} products</p>
                </div>
                <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              </Link>
              {children.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border pt-3">
                  {children.map((c: Cat) => (
                    <Link
                      key={c.id}
                      to="/category/$slug"
                      params={{ slug: c.slug }}
                      className="rounded-full border border-border bg-background px-2.5 py-1 text-xs capitalize text-muted-foreground hover:border-primary/40 hover:text-foreground"
                    >
                      {c.name}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {orphans.length > 0 && (
        <div className="mt-8">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Other</h3>
          <div className="flex flex-wrap gap-2">
            {orphans.map((c: Cat) => (
              <Link
                key={c.id}
                to="/category/$slug"
                params={{ slug: c.slug }}
                className="rounded-full border border-border bg-surface px-3 py-1 text-xs capitalize hover:border-primary/40"
              >
                {c.name}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
