## Automated Vendor Price Scraping

Build a scraping system that periodically fetches vendor product pages, extracts price + stock + product URL, and updates the `prices` table. Admin gets a configuration UI per vendor product, an activity log, and a manual "scrape now" button.

### 1. Database (migration)

**New enum** `scrape_status`: `success | failed | skipped | needs_review`

**New table `scrape_targets`** — one row per (product, vendor) pair:
- `id uuid pk`
- `product_id uuid`, `vendor_id uuid` (unique together)
- `product_url text` — the live vendor page URL (this is the "vendor product link" that gets auto-updated)
- `price_selector text` — CSS selector OR JSON path (e.g. `.price-now` or `$.product.price`)
- `stock_selector text nullable` — optional in-stock indicator
- `engine text` — `firecrawl` | `fetch` | `auto` (default `auto`)
- `enabled boolean default true`
- `last_scraped_at timestamptz nullable`
- `last_status scrape_status nullable`
- `last_price_ghs numeric nullable`
- `consecutive_failures int default 0`
- `created_at`, `updated_at`
- RLS: admin-only read/write

**New table `scrape_runs`** — audit log per scrape attempt:
- `id`, `target_id`, `product_id`, `vendor_id`
- `started_at`, `finished_at`
- `status scrape_status`
- `engine_used text`
- `old_price_ghs numeric nullable`, `new_price_ghs numeric nullable`
- `old_in_stock boolean nullable`, `new_in_stock boolean nullable`
- `old_product_url text nullable`, `new_product_url text nullable`
- `applied boolean` — false when sanity-guard sent it to review
- `error text nullable`
- `raw_excerpt text nullable` — short snippet for debugging
- RLS: admin read; system writes via service role

### 2. Sanity guard rules

When a scrape returns a price:
- If no price extracted → `failed`, do not apply.
- If `|new - old| / old > 0.5` (>50% swing) → `needs_review`, do not apply, flag in UI.
- If price is 0 or negative → `failed`.
- Otherwise → apply: update `prices.price_ghs`, `prices.in_stock`, `prices.product_url`. The existing `prices_record_history()` trigger logs to `price_history` automatically.

### 3. Scraper engine

**File:** `src/lib/scraper.server.ts` — pure server module (uses `process.env`, never client-imported).

Two engines, primary + fallback:
- **Firecrawl** (preferred): POST to Firecrawl scrape API using `FIRECRAWL_API_KEY` from connector. Use `formats: [{ type: 'json', prompt: 'Extract price in GHS as number, in_stock boolean, canonical product URL' }]`. Robust against JS-rendered/anti-bot pages.
- **Plain fetch**: `fetch(product_url)` → parse with a small CSS-selector helper (use `node-html-parser`, Worker-safe). Apply `price_selector` to extract text, regex out the number.

When `engine = 'auto'`: try Firecrawl first; if it errors or returns no price, fall back to fetch.

Returns `{ price, in_stock, canonical_url, engine_used, raw_excerpt }` or throws.

### 4. Scrape orchestrator

**File:** `src/lib/scrape-runner.server.ts`

Function `runScrape(targetIds?: string[])`:
- Loads enabled targets (or specific IDs).
- For each target sequentially (with small concurrency cap of 3):
  1. Insert `scrape_runs` row with `started_at`.
  2. Capture `old_*` from current `prices` row.
  3. Call scraper.
  4. Apply sanity guard.
  5. If apply: `UPDATE prices SET price_ghs, in_stock, product_url WHERE product_id AND vendor_id`.
  6. Update target: `last_scraped_at`, `last_status`, `last_price_ghs`, reset/increment `consecutive_failures`.
  7. Update run row with `finished_at`, status, deltas, `applied`, `error`.
- After batch, call `recompute_deal_scores()` RPC so dashboards reflect new prices.
- Returns summary `{ total, applied, needs_review, failed }`.

### 5. API routes

- **`POST /api/admin/scrape/run`** (admin-gated, JWT bearer via existing `admin-fetch`): body `{ targetIds?: string[], vendorId?, productId? }`. Triggers `runScrape` and returns summary. Used for manual "Scrape now" buttons.
- **`POST /api/admin/scrape/review`**: body `{ runId, action: 'approve' | 'reject' }`. Approve writes the new values to `prices`; reject marks run `applied=false` and clears `needs_review` flag.
- **`POST /api/public/scrape-cron`**: bearer = `SUPABASE_SERVICE_ROLE_KEY` (same pattern as recompute-deals). Calls `runScrape()` for all enabled targets. Wired to pg_cron.
- Extend **`/api/admin/resources`** with a `scrape_targets` resource (list/create/update/delete) and `scrape_runs` (list with filters).

### 6. Cron schedule

After deploy, run via supabase insert tool (not migration — contains stable URL + key):
```sql
select cron.schedule(
  'auto-scrape-prices', '0 */6 * * *',  -- every 6 hours
  $$ select net.http_post(
       url:='https://project--e6511cb5-7225-4d68-80d2-9d597ada4f10.lovable.app/api/public/scrape-cron',
       headers:='{"Authorization":"Bearer <SERVICE_ROLE_KEY>","Content-Type":"application/json"}'::jsonb,
       body:='{}'::jsonb
     ); $$
);
```

### 7. Admin UI

**New page `/admin/scrape-targets`** (`src/routes/admin.scrape-targets.tsx`):
- Dense table: Product · Vendor · URL · Engine · Enabled · Last scraped · Last status badge · Last price · Failures.
- "Add target" / edit dialog: product+vendor selectors, URL, price selector, stock selector, engine choice, enabled toggle.
- Per-row "Scrape now" button → calls `/api/admin/scrape/run` with that target ID, toasts result.
- Bulk "Scrape all enabled" button at top.

**New page `/admin/scrape-activity`** (`src/routes/admin.scrape-activity.tsx`):
- Table of recent `scrape_runs` (last 200), filterable by status / vendor / product / date.
- Columns: time · target · engine · status badge · old → new price (with delta %) · old/new URL diff · applied?
- For `needs_review` rows: inline Approve / Reject buttons calling `/api/admin/scrape/review`.
- Top KPI strip: runs in last 24h, applied, needs review, failed.

**Sidebar additions** in `src/routes/admin.tsx`: "Scrape Targets", "Scrape Activity".

**Dashboard widget** in `admin.index.tsx`: small card "Last scrape run: Xm ago · Y applied · Z need review" linking to activity page.

**Prices admin enhancement** (`admin.prices.tsx`): show a small badge on each price row indicating "Auto" (has scrape target) vs "Manual", plus a quick "Configure scraper" button that deep-links to the target editor pre-filled.

### 8. Dependencies & connector

- Add npm package `node-html-parser` (Worker-safe, no native bindings).
- Link **Firecrawl** connector via `standard_connectors--connect`. After link, `FIRECRAWL_API_KEY` is available server-side. The fetch fallback handles cases where Firecrawl is missing or out of credits.

### Security notes

- All admin routes require JWT + `has_role(uid, 'admin')` check (same pattern as existing `api.admin.resources.ts`).
- Cron route uses timing-safe bearer comparison against `SUPABASE_SERVICE_ROLE_KEY` (same pattern as `recompute-deals`).
- Zod-validate every payload (URLs, selectors limited to safe chars, IDs as uuid).
- Never expose Firecrawl key to client.

### Files

**Created:** migration (tables + enum + RLS), `src/lib/scraper.server.ts`, `src/lib/scrape-runner.server.ts`, `src/routes/api.admin.scrape.run.ts`, `src/routes/api.admin.scrape.review.ts`, `src/routes/api.public.scrape-cron.ts`, `src/routes/admin.scrape-targets.tsx`, `src/routes/admin.scrape-activity.tsx`.

**Edited:** `src/routes/admin.tsx` (sidebar), `src/routes/admin.index.tsx` (widget), `src/routes/admin.prices.tsx` (badge + link), `src/routes/api.admin.resources.ts` (new resources), `package.json` (`node-html-parser`).

**Post-deploy actions (I'll run):** link Firecrawl connector via the connect tool; insert pg_cron job via supabase insert tool.
