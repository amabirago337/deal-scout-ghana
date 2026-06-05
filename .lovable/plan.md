
## Goal

1. Allow categories to nest more than one level deep (e.g. Fashion → Watches → Men's Watches).
2. Redesign the admin `/admin/categories` page so a long, deeply nested list stays scannable.

The DB already supports this — `categories.parent_id` is a self-referencing FK and `descendantSlugs()` in `src/lib/categories.ts` is fully recursive. The current limitation is purely in the UI (admin form caps parents to top-level, list renders only 2 levels, public pages do the same).

---

## Changes

### 1. Admin form — allow any non-descendant as parent
`src/routes/admin.categories.tsx`
- Replace the `parentOptions` filter (currently `!c.parent_id && c.id !== form.id`) with a helper that excludes the category being edited **and all of its descendants** (prevents cycles).
- Render the parent `<Select>` options with indentation that reflects depth, so picking a grandparent vs a parent is obvious.
- Drop the "supports one level of subcategories" copy under the page title.

### 2. Admin list — collapsible tree (the neatness fix)
Replace the flat indented table with a compact **tree view** card list:

```text
▾ Fashion                       12 products    [edit] [delete]
   ▾ Watches                     5 products    [edit] [delete]
        Men's Watches            2 products    [edit] [delete]
        Women's Watches          3 products    [edit] [delete]
   ▸ Shoes                       4 products
▸ Electronics                   38 products
```

Behavior:
- Each parent row has a chevron toggle; children are hidden by default. Toggling is local state (no reload).
- A single "Expand all / Collapse all" control at the top right of the list card.
- Rows are flex items (not table rows) so deep indentation doesn't push action buttons off-screen on narrow viewports; actions stay right-aligned via `ml-auto`.
- Indentation is a subtle left border + 16px per depth level rather than the current `paddingLeft: depth * 20`, so 3–4 deep levels still look tidy.
- The search input filters across the whole tree; matching nodes auto-expand their ancestors so hits are visible.
- Show a small muted **N products** count per node (fetch once: `select category, categories from products`, count by slug including descendants — same logic already in `src/routes/categories.tsx`).
- Empty state and loading state stay the same.

No new dependencies — built from existing shadcn primitives (`Card`, `Button`, `Input`, `lucide-react` chevrons).

### 3. Recursion fixes in pages that currently assume 2 levels
Public surfaces already use `descendantSlugs` for product matching, so counts/filters work — but rendering still hardcodes "parent → direct children only". Update:

- `src/routes/categories.tsx` — render the tree recursively (parent card → nested child chips that themselves expand if they have children). Keep the card layout; just allow one more visual level of nested chips. Product counts already aggregate via descendants logic — extend that helper to be truly recursive (currently sums only direct children).
- `src/routes/search.tsx` — depth-aware indent loop (already a manual 2-level walk) → replace with a recursive walker capped at, say, depth 3 visually with `↳` markers.
- `src/routes/index.tsx` — homepage "top categories" count uses only direct children; switch to recursive descendant count so a parent like Fashion shows the true total.
- `src/routes/admin.products.tsx` — the category multi-select renders parents + direct children; replace with recursive indented walker so 3rd-level categories are selectable.

### 4. No schema migration required
`parent_id` is already nullable + self-referencing. We rely on the UI cycle guard (excluding descendants from parent options) rather than a DB trigger to keep the change small and reversible.

---

## Files touched

- `src/routes/admin.categories.tsx` — form parent options + new collapsible tree UI + per-node product counts
- `src/routes/categories.tsx` — recursive rendering + recursive count helper
- `src/routes/search.tsx` — recursive category filter walker
- `src/routes/index.tsx` — recursive descendant count for homepage tiles
- `src/routes/admin.products.tsx` — recursive indented category picker
- `src/lib/categories.ts` — add small `descendantIds(all, id)` helper used by the admin cycle guard and count aggregation

No DB migration, no API changes, no new packages.
