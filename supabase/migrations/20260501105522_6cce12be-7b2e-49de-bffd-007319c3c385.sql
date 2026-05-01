-- Repair Devnik HP laptop price row that was corrupted by a related-product URL drift.
UPDATE public.prices
SET product_url = 'https://www.devnikghana.com/products/hp-laptop-15-fd0154wm',
    price_ghs = 10150,
    in_stock = true
WHERE product_id = (
  SELECT product_id FROM public.scrape_targets WHERE id = '2317e9f0-63ec-4031-bfe4-4c4bbcb56e26'
)
AND vendor_id = (
  SELECT vendor_id FROM public.scrape_targets WHERE id = '2317e9f0-63ec-4031-bfe4-4c4bbcb56e26'
);

SELECT public.recompute_deal_scores();