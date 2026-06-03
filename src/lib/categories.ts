// Shared helpers for category hierarchy used by both client and server code.

export type CategoryNode = {
  id: string;
  slug: string;
  name: string;
  sort_order: number;
  parent_id: string | null;
};

/**
 * Returns the slug of the given category plus all of its descendants (recursive).
 * If the slug isn't found, returns just [slug] so callers still get a sensible filter.
 */
export function descendantSlugs(all: CategoryNode[], slug: string): string[] {
  const node = all.find((c) => c.slug === slug);
  if (!node) return [slug];
  const out: string[] = [slug];
  const stack: string[] = [node.id];
  while (stack.length) {
    const id = stack.pop()!;
    for (const c of all) {
      if (c.parent_id === id) {
        out.push(c.slug);
        stack.push(c.id);
      }
    }
  }
  return out;
}

/** Returns direct children of `parentSlug`. */
export function childrenOf(all: CategoryNode[], parentSlug: string | null): CategoryNode[] {
  const parent = parentSlug ? all.find((c) => c.slug === parentSlug) : null;
  const parentId = parent?.id ?? null;
  return all
    .filter((c) => c.parent_id === parentId)
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
}

/** Top-level categories (parent_id IS NULL), sorted. */
export function topLevel(all: CategoryNode[]): CategoryNode[] {
  return childrenOf(all, null);
}
