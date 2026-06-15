// Lightweight natural-language query parser for product search.
// Extracts variant attributes (condition, storage) from a free-text query
// so the user can type "brand new iphone 17 pro 256gb" and have the system
// pre-filter without making them touch a filter sidebar.

export type ParsedQuery = {
  /** The original query with detected attribute tokens stripped out. */
  cleaned: string;
  /** Detected attribute filters (lowercased canonical values). */
  attributes: Record<string, string>;
};

const CONDITION_PATTERNS: Array<{ value: string; re: RegExp }> = [
  { value: "New", re: /\b(?:brand[\s-]?new|brand-new|new)\b/i },
  { value: "Used", re: /\b(?:used|second[\s-]?hand|pre[\s-]?owned)\b/i },
  { value: "Refurbished", re: /\b(?:refurb(?:ished)?|reconditioned)\b/i },
];

// Capture storage: "256gb", "256 gb", "1tb", "1 tb"
const STORAGE_RE = /\b(\d{1,4})\s?(gb|tb)\b/i;

export function parseQuery(input: string): ParsedQuery {
  let s = input ?? "";
  const attrs: Record<string, string> = {};

  for (const c of CONDITION_PATTERNS) {
    if (c.re.test(s)) {
      attrs.condition = c.value;
      s = s.replace(c.re, " ");
      break;
    }
  }

  const m = s.match(STORAGE_RE);
  if (m) {
    const unit = m[2].toUpperCase();
    attrs.storage = `${m[1]}${unit}`;
    s = s.replace(STORAGE_RE, " ");
  }

  return {
    cleaned: s.replace(/\s+/g, " ").trim(),
    attributes: attrs,
  };
}
