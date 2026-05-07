## Goal
Wipe all dummy product/vendor/pricing data so you can start entering real data manually, while preserving user accounts, admin roles, and app configuration.

## What gets deleted
A single migration will `TRUNCATE ... RESTART IDENTITY CASCADE` these tables in dependency order:

1. `scrape_runs` — scrape history
2. `scrape_targets` — scraper configurations
3. `price_alerts` — user price alerts (tied to products)
4. `click_events` — outbound click tracking
5. `price_history` — historical price points
6. `deal_scores` — computed best-price/discount cache
7. `prices` — vendor price rows
8. `products` — product catalog
9. `vendors` — vendor list
10. `brands` — brand list

## What is preserved
- `auth.users` — login accounts stay intact
- `profiles` — user profiles
- `user_roles` — your admin role stays
- `app_settings` — site tagline, featured categories, trending count, recompute bearer
- pg_cron `auto-scrape-prices` schedule (if currently active)
- All edge cache / KV entries will naturally repopulate on next request; nothing to do

## Post-wipe sanity
After the migration runs I will:
- Run `recompute_deal_scores()` once so the `deal_scores` table is cleanly empty
- Verify the homepage, deals page, and admin tables render the empty state without errors
- Confirm the admin UI lets you add a vendor → product → price → scrape target end-to-end

## Notes
- This is destructive and irreversible. Make sure no real data has been added yet.
- `price_alerts` belonging to existing users will be removed because they reference products that will no longer exist. Users will need to re-create alerts on the new catalog.
- No schema changes — only data is removed.

Approve and I'll execute the wipe migration and verify the empty state.
