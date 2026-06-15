## Product Variants — Storage, Condition, and More

Add a flexible **variant system** so a single product (e.g. "iPhone 17 Pro") can have multiple buyable variations (128GB New, 256GB Used, etc.), each with its own vendor prices. Search becomes variant-aware: a guided picker for vague queries, instant matching for explicit queries.

---

### 1. Data model

Three new tables + one column change. Prices move from product → variant.

```text
products (existing)
  └── product_attributes      ← which axes this product uses (Storage, Condition, Color…)
        └── variants          ← one row per buyable combination
              └── prices      ← prices attach here instead of product
```

**`product_attributes`** — per-product axis definition
- `product_id`, `name` (e.g. "Storage"), `slug` ("storage"), `sort_order`
- `values jsonb` — ordered list like `["128GB","256GB","512GB"]`

**`variants`** — one row per combination
- `product_id`, `sku` (auto, e.g. `iphone-17-pro-256gb-new`)
- `attributes jsonb` — `{ "storage":"256GB", "condition":"New" }`
- `image_url` (optional, overrides product image)
- `is_default boolean` — used when search resolves to a product without a specific variant

**`prices`** — add `variant_id uuid` (nullable for back-compat, but new prices require it)

A **global condition vocabulary** is seeded (`New`, `Used`, `Refurbished`) so it's filterable consistently across categories. Other axes (Storage, Color, Size) are free-form per product.

---

### 2. Admin UI

**Product form** gets a new "Variants" section:
- Define axes (e.g. add "Storage" with values 128/256/512, add "Condition" with New/Used)
- Click "Generate combinations" → creates one variant row per combo; admin can delete unwanted ones, mark one default, and override images per variant
- Prices admin page: vendor price now picks **Product → Variant** (cascading dropdown)

Products without variants still work — a hidden "default" variant is auto-created so prices have something to attach to.

---

### 3. Smart search

**Query parser** runs server-side before the search query. It extracts:
- **Condition** keywords: "new", "brand new", "used", "second hand", "refurbished"
- **Storage** patterns: `\b(\d+)\s?(gb|tb)\b`
- **Color** (matched against seen variant values)

Three resolution paths:

| Query | Behavior |
|---|---|
| `"iphone 17 pro"` (vague, product has variants) | Show product card with a **variant prompt overlay** ("Which condition? New / Used") before revealing price. After pick, card shows cheapest matching variant. |
| `"used iphone 17 pro 256gb"` (explicit, resolves to 1 variant) | Card jumps straight to that variant's cheapest price; click → product page with that variant pre-selected |
| `"iphone 17 pro 256gb"` (partial — storage but no condition) | Prompt only for the missing axis (Condition) |

Parsed attributes are echoed as **removable filter chips** at the top of results so users can broaden ("× Used").

---

### 4. Search filters (sidebar)

The filter sidebar reads `product_attributes` across the current result set and auto-renders sections:
- **Condition** (always shown when any result has variants with condition)
- **Storage** (shown when any result has a Storage axis)
- Any other axis the data exposes

Implemented via a new `variant_facets` server fn that aggregates distinct attribute values for the current filtered set.

---

### 5. Product detail page

- **Variant picker** above the price block: pill groups per axis (Storage: 128 / 256 / 512 · Condition: New / Used)
- URL syncs picker state via search params (`?storage=256gb&condition=new`) so variants are shareable
- Vendor comparison table filters to the selected variant
- Price history chart scoped to the selected variant
- JSON-LD `AggregateOffer` reflects the selected variant's offer set (better SEO than mixing conditions)

---

### 6. Migration plan

Since there's no production data yet, single clean migration:
1. Create `product_attributes`, `variants` tables with RLS + GRANTs
2. Add `variant_id` to `prices` (FK, NOT NULL after seed)
3. Update `search_products` SQL function to return variant-aware rows
4. Update `recompute_deal_scores` to compute per-variant deals

---

### Technical details

- **Parser**: pure TS module (`src/lib/query-parser.ts`) — regex + token matching against known axis values cached from DB
- **Search server fn** returns `{ products, variantPrompts }` where `variantPrompts` flags products that need user disambiguation
- **Variant picker URL state**: TanStack `validateSearch` with `condition`, `storage`, plus catch-all `attrs` for future axes
- **Backwards compat**: any old `products.category` / `categories[]` logic stays; variants are additive
- **SEO**: variant URLs use `?` params (not separate pages) to avoid duplicate-content; canonical points to base product

---

### Files to create / edit

**New**
- `supabase/migrations/…_variants.sql`
- `src/lib/query-parser.ts`
- `src/lib/variants.ts` (helpers: combinations, default-variant, facet aggregation)
- `src/components/variant-picker.tsx`
- `src/components/variant-prompt.tsx` (overlay on search card)

**Edited**
- `src/routes/admin.products.tsx` — variants section
- `src/routes/admin.prices.tsx` — variant selector on price form
- `src/lib/api.server.ts` — variant-aware `searchProducts`, facet aggregation
- `src/routes/api.search.ts` + `src/routes/search.tsx` — new params, prompts, dynamic filters
- `src/routes/product.$slug.tsx` — variant picker, scoped offers/history
- `src/routes/api.products.$slug.ts` — variant grouping in response
- `src/components/product-card.tsx` — variant-aware price display
- `src/integrations/supabase/types.ts` — regenerated after migration

---

### Out of scope (flag for later)

- Per-variant images carousel on detail page (only single override for now)
- Bulk variant import/CSV
- Variant-level stock counts (still just `in_stock` boolean per offer)
