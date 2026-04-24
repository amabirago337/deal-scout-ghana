
# PriceWise Ghana — MVP Build Plan

A price comparison and deals platform for Ghana. Modern fintech aesthetic — dark by default, sharp typography, data-dense, feels like a price-intelligence tool rather than a marketplace.

## What we're building (v1)

A fully working web app with realistic seeded data for ~80 Ghanaian products (phones, TVs, laptops, appliances) across multiple vendors (Jumia, Compughana, Telefonika, Franko Trading, Tonaton sellers, etc.), with 30 days of seeded price history.

### Pages

1. **Homepage (`/`)**
   - Sticky search bar centered as the hero
   - "Trending deals" rail (top 6 biggest discounts today)
   - Category tiles: Phones, TVs, Laptops, Audio, Appliances
   - Live stats strip: products tracked, vendors monitored, avg savings
   - WhatsApp share footer

2. **Search results (`/search?q=...`)**
   - Product grid with thumbnail, name, lowest price, vendor count, deal-score badge
   - Filters sidebar: price range slider (GHS), brand, category, vendor, location, deal score
   - Sort: relevance, price low→high, biggest discount, recently updated
   - Empty state with suggested searches

3. **Product detail (`/product/$slug`)** — SEO-friendly slug like `iphone-13-128gb-price-ghana`
   - Product header: image, name, brand, category, deal-score badge
   - **Vendor price comparison table**: vendor, location, price (GHS), last updated, "View deal" link → affiliate-tracked outbound
   - **"Best Deal" highlight card** at the top with savings vs avg
   - **Price history line chart** (30-day, recharts)
   - "Track this product" button → opens price-alert modal (email + target price)
   - WhatsApp share button (pre-filled message with product + best price)
   - SEO: per-route head() with title, description, og:image, schema.org Product + AggregateOffer JSON-LD

4. **Deals page (`/deals`)**
   - Daily deals grid sorted by discount %
   - Filter chips: category, min discount %
   - Deal-score labels: Great Deal / Fair Price / Overpriced
   - "Refreshed daily" timestamp

5. **Category page (`/category/$slug`)**
   - Filtered product list scoped to one category

6. **My Alerts (`/alerts`)** — requires sign-in
   - List of tracked products + target prices, edit/delete
   - Triggered email when current price ≤ target

### Cross-cutting UX
- Mobile-first; sticky search bar on every page
- Skeleton loaders, optimistic UI on alert creation
- Lazy images, route preloading on intent
- WhatsApp share button on product/deals pages
- AdSense placeholder slots reserved (header banner, in-grid every 12 cards, product page sidebar) — empty `<div data-ad-slot>` containers ready to wire up post-launch

### Visual direction (Modern fintech)
- Dark mode default with light toggle
- Deep slate/near-black background, electric green (#00D084-ish) for "Great Deal" / savings, red for price hikes, neutral whites for body
- Sharp sans-serif (Inter), tabular numerals for all prices
- Data-dense cards with subtle borders, no heavy shadows
- Generous use of small charts/sparklines

---

## Data model (Lovable Cloud / Postgres)

```text
products
  id, slug (unique), name, brand, category, image_url,
  description, specs (jsonb), created_at

vendors
  id, name, slug, location, logo_url, trust_score (0-100), affiliate_tag

prices
  id, product_id, vendor_id, price_ghs (numeric), product_url,
  in_stock (bool), last_updated

price_history
  id, product_id, vendor_id, price_ghs, recorded_at
  -- indexed on (product_id, recorded_at)

deal_scores  (computed nightly, cached)
  product_id, current_best_price, avg_30d, discount_pct,
  label (great_deal | fair | overpriced), updated_at

profiles  (auth users)
  id, email, display_name, created_at

price_alerts
  id, user_id, product_id, target_price_ghs,
  active, last_notified_at, created_at

click_events  (affiliate tracking)
  id, product_id, vendor_id, user_id (nullable), referrer, created_at
```

RLS: products / vendors / prices / price_history / deal_scores are publicly readable. profiles / price_alerts / click_events are user-scoped via `auth.uid()`.

---

## Server routes (TanStack server routes under `src/routes/api/`)

- `GET /api/products` — list w/ filters (category, brand, q, sort, limit, cursor)
- `GET /api/products/$slug` — product + current vendor prices + 30d history + deal score
- `GET /api/search?q=` — full-text + trigram search across products
- `GET /api/deals?category=&min_discount=` — sorted by discount %
- `POST /api/alerts` — create/update price alert (auth required)
- `GET /api/alerts` — list current user's alerts
- `DELETE /api/alerts/$id`
- `POST /api/click` — log affiliate click, returns vendor URL
- `POST /api/public/recompute-deals` — cron-callable, recomputes `deal_scores` and triggers due alert emails

A pg_cron job calls `/api/public/recompute-deals` every 6 hours.

---

## AI / deal scoring (Phase 1, in this MVP)

Simple, deterministic logic — no LLM needed yet:
- For each product: `avg_30d` = mean of price_history last 30 days
- `discount_pct` = (avg_30d − current_best_price) / avg_30d
- Label:
  - `great_deal` if discount_pct ≥ 15%
  - `overpriced` if discount_pct ≤ −5%
  - else `fair`

This runs on the cron job and is cached in `deal_scores`. Phase 2 (post-MVP) can layer Lovable AI Gateway for product-name normalization/matching across vendors and natural-language deal summaries.

---

## Email price alerts

Uses Lovable's built-in email infrastructure (auto-enabled with Lovable Cloud). When the cron job recomputes scores, any active alert where `current_best_price ≤ target_price_ghs` triggers a transactional email: "Price drop! [Product] is now GHS X at [Vendor]" with a CTA back to the product page. Sets `last_notified_at` to avoid re-spamming until price rises and drops again.

User flow: on product page → "Track price" button → modal asks for target price → if not signed in, prompts magic-link sign-in → creates alert. `/alerts` page lists/manages them.

---

## SEO

- Per-route `head()` with unique title, description, og:title, og:description, og:image (product image for product pages, category banner for categories)
- Slugged product URLs (`/product/iphone-13-128gb-price-ghana`)
- Schema.org JSON-LD: `Product` + `AggregateOffer` on product pages, `BreadcrumbList` everywhere
- `sitemap.xml` and `robots.txt` server routes generated from product list
- SSR enabled by default (TanStack Start)

---

## Build phases

**Phase 1 — Foundation & UI shell**
- Design system (dark fintech theme, color tokens, typography)
- Root layout with sticky header + search bar + footer
- Homepage with hero search, category tiles, trending deals (mock data)
- Empty product/deals/search routes wired up

**Phase 2 — Data layer**
- Cloud schema (tables above) + RLS
- Seed script: ~80 products across 5 categories, 4–6 vendors each, 30 days of price history with realistic fluctuation
- Server API routes for products / search / deals

**Phase 3 — Product & deals experience**
- Product detail page: vendor table, best-deal card, price history chart, WhatsApp share, schema.org JSON-LD
- Deals page with discount sorting and deal-score badges
- Search results with filters

**Phase 4 — Alerts & accounts**
- Email auth (magic link)
- Price alert modal + `/alerts` management page
- Cron-triggered recompute + alert email sending
- Affiliate click tracking endpoint

**Phase 5 — Polish & SEO**
- sitemap.xml + robots.txt
- AdSense placeholder slots
- Performance pass (image optimization, route preloading, lighthouse > 90 mobile)

---

## Technical details (for reference)

- Stack: TanStack Start (React 19, SSR) + Tailwind v4 + Lovable Cloud (Postgres + auth + edge functions + email)
- Charts: `recharts` (already supported)
- Search: Postgres full-text + `pg_trgm` for typo tolerance
- Price formatting: `Intl.NumberFormat('en-GH', { style: 'currency', currency: 'GHS' })`
- Cron: pg_cron hitting `/api/public/recompute-deals` (HMAC-verified)
- Scrapers (out of MVP scope): can be added later as scheduled edge functions or an external service writing into the same Postgres tables — schema is designed for this from day one

---

## Out of scope for v1 (intentionally)
- Live scraping of Jumia/Tonaton (legal + anti-bot complexity; seed data ships first)
- Vendor self-service portal
- Mobile app
- AI product matching (Phase 2 feature)
- Real AdSense integration (placeholders only)
- Payments (no transactions on platform — affiliate model)
