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

/** Returns the set of descendant ids (NOT including the category itself). */
export function descendantIds(all: CategoryNode[], id: string): Set<string> {
  const out = new Set<string>();
  const stack: string[] = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const c of all) {
      if (c.parent_id === cur && !out.has(c.id)) {
        out.add(c.id);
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

/**
 * Recursive depth-first traversal yielding every category with its depth.
 * Useful for rendering indented lists / selects.
 */
export function flattenTree<T extends CategoryNode>(
  all: T[],
  parentId: string | null = null,
  depth = 0,
): { node: T; depth: number }[] {
  const sorted = all
    .filter((c) => (c.parent_id ?? null) === parentId)
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  const out: { node: T; depth: number }[] = [];
  for (const n of sorted) {
    out.push({ node: n, depth });
    out.push(...flattenTree(all, n.id, depth + 1));
  }
  return out;
}

/** Returns the chain of ancestor ids from immediate parent up to root. */
export function ancestorIds(all: CategoryNode[], id: string): string[] {
  const out: string[] = [];
  let cur = all.find((c) => c.id === id);
  while (cur && cur.parent_id) {
    out.push(cur.parent_id);
    cur = all.find((c) => c.id === cur!.parent_id);
  }
  return out;
}
