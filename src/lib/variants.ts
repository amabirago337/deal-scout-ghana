// Shared helpers for the product variants system.
// An "axis" is a variant dimension (Storage, Condition, Color…).
// A "variant" is a concrete combination of values for those axes.

export type Axis = {
  slug: string; // url-safe key, e.g. "storage"
  name: string; // display label, e.g. "Storage"
  values: string[]; // ordered list of allowed values, e.g. ["128GB","256GB","512GB"]
};

export type Variant = {
  id: string;
  product_id: string;
  sku: string;
  attributes: Record<string, string>; // { storage: "256GB", condition: "New" }
  image_url: string | null;
  is_default: boolean;
};

// Built-in axes recognised globally. Other axes are free-form per product.
export const CONDITION_AXIS: Axis = {
  slug: "condition",
  name: "Condition",
  values: ["New", "Used", "Refurbished"],
};

export function slugifyValue(v: string): string {
  return v.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

// Cartesian product of axis values → one entry per combo.
export function generateCombinations(axes: Axis[]): Record<string, string>[] {
  if (axes.length === 0) return [];
  let acc: Record<string, string>[] = [{}];
  for (const axis of axes) {
    const next: Record<string, string>[] = [];
    for (const partial of acc) {
      for (const value of axis.values) {
        next.push({ ...partial, [axis.slug]: value });
      }
    }
    acc = next;
  }
  return acc;
}

export function buildSku(productSlug: string, attributes: Record<string, string>): string {
  const parts = Object.entries(attributes)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, v]) => slugifyValue(v));
  return [productSlug, ...parts].filter(Boolean).join("-");
}

export function variantLabel(
  attributes: Record<string, string>,
  axes: Axis[] = []
): string {
  const order = axes.length > 0 ? axes.map((a) => a.slug) : Object.keys(attributes);
  return order
    .map((slug) => attributes[slug])
    .filter(Boolean)
    .join(" · ");
}

// True when every supplied attr value matches the variant.
export function variantMatches(
  variant: Pick<Variant, "attributes">,
  filters: Record<string, string>
): boolean {
  for (const [k, v] of Object.entries(filters)) {
    if (!v) continue;
    const av = variant.attributes[k];
    if (!av || av.toLowerCase() !== v.toLowerCase()) return false;
  }
  return true;
}

// Pick the "preferred" variant given user filters and a fallback policy.
// Returns null when nothing matches.
export function pickVariant(
  variants: Variant[],
  filters: Record<string, string>
): Variant | null {
  const matching = variants.filter((v) => variantMatches(v, filters));
  if (matching.length === 0) return null;
  return matching.find((v) => v.is_default) ?? matching[0];
}

// Aggregate distinct attribute values across a set of variants, grouped by axis slug.
export function collectFacets(
  variants: Variant[]
): Record<string, { value: string; count: number }[]> {
  const out: Record<string, Map<string, number>> = {};
  for (const v of variants) {
    for (const [slug, value] of Object.entries(v.attributes)) {
      if (!value) continue;
      const m = out[slug] ?? new Map<string, number>();
      m.set(value, (m.get(value) ?? 0) + 1);
      out[slug] = m;
    }
  }
  const result: Record<string, { value: string; count: number }[]> = {};
  for (const [slug, m] of Object.entries(out)) {
    result[slug] = Array.from(m.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  }
  return result;
}

function humanizeAxisKey(key: string): string {
  const words = key.replace(/[_-]+/g, " ").trim();
  return words.replace(/\b\w/g, (c) => c.toUpperCase());
}

function toValues(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" || typeof raw === "number" ? [raw] : [];
  const out: string[] = [];
  for (const v of list) {
    if (typeof v !== "string" && typeof v !== "number") continue;
    const s = String(v).trim();
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

/**
 * Accepts any stored `attribute_axes` shape and returns canonical Axis[].
 * - Canonical arrays `[{slug,name,values}]` are preserved (order kept).
 * - Legacy object maps `{ platform: ["PS5","PS4"] }` become axes with readable labels.
 * - null / malformed input yields [].
 */
export function normalizeAxes(input: unknown): Axis[] {
  let raw = input;
  if (typeof raw === "string") {
    try { raw = JSON.parse(raw); } catch { return []; }
  }
  const out: Axis[] = [];
  const seen = new Set<string>();
  const push = (slugRaw: unknown, nameRaw: unknown, valuesRaw: unknown) => {
    if (typeof slugRaw !== "string" && typeof nameRaw !== "string") return;
    const base = typeof slugRaw === "string" && slugRaw.trim() ? slugRaw : String(nameRaw);
    const slug = slugifyValue(base).replace(/-/g, "_") || "";
    if (!slug || seen.has(slug)) return;
    const name = typeof nameRaw === "string" && nameRaw.trim() ? nameRaw.trim() : humanizeAxisKey(base);
    seen.add(slug);
    out.push({ slug: typeof slugRaw === "string" && slugRaw.trim() ? slugRaw.trim() : slug, name, values: toValues(valuesRaw) });
  };
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        const o = item as Record<string, unknown>;
        push(o["slug"] ?? o["key"], o["name"] ?? o["label"], o["values"]);
      }
    }
  } else if (raw && typeof raw === "object") {
    for (const [key, values] of Object.entries(raw as Record<string, unknown>)) {
      push(key, undefined, values);
    }
  }
  return out;
}
