
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE INDEX IF NOT EXISTS idx_products_name_trgm
  ON public.products USING gin (name extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_products_brand_trgm
  ON public.products USING gin (brand extensions.gin_trgm_ops);

CREATE OR REPLACE FUNCTION public.search_products(
  q text,
  category_filter text DEFAULT NULL,
  brand_filter text DEFAULT NULL,
  result_limit int DEFAULT 200
)
RETURNS TABLE (id uuid, score real)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  WITH base AS (
    SELECT
      p.id,
      CASE
        WHEN q IS NULL OR length(trim(q)) = 0 THEN 0::real
        ELSE GREATEST(
          extensions.similarity(p.name, q),
          extensions.similarity(p.brand, q) * 0.6
        )
      END AS score
    FROM public.products p
    WHERE
      (category_filter IS NULL OR p.category::text = category_filter)
      AND (brand_filter IS NULL OR p.brand = brand_filter)
      AND (
        q IS NULL
        OR length(trim(q)) = 0
        OR p.name ILIKE '%' || q || '%'
        OR p.brand ILIKE '%' || q || '%'
        OR extensions.similarity(p.name, q) > 0.2
        OR extensions.similarity(p.brand, q) > 0.3
      )
  )
  SELECT id, score
  FROM base
  ORDER BY score DESC, id
  LIMIT result_limit;
$$;

CREATE OR REPLACE FUNCTION public.recompute_deal_scores()
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  affected int;
BEGIN
  WITH best AS (
    SELECT
      pr.product_id,
      MIN(pr.price_ghs) AS best_price
    FROM public.prices pr
    WHERE pr.in_stock = true
    GROUP BY pr.product_id
  ),
  best_vendor AS (
    SELECT DISTINCT ON (pr.product_id)
      pr.product_id,
      pr.vendor_id
    FROM public.prices pr
    JOIN best b ON b.product_id = pr.product_id AND pr.price_ghs = b.best_price
    WHERE pr.in_stock = true
    ORDER BY pr.product_id, pr.vendor_id
  ),
  daily_low AS (
    SELECT
      product_id,
      date_trunc('day', recorded_at) AS day,
      MIN(price_ghs) AS day_low
    FROM public.price_history
    WHERE recorded_at >= now() - interval '30 days'
    GROUP BY product_id, date_trunc('day', recorded_at)
  ),
  avg_30 AS (
    SELECT product_id, AVG(day_low)::numeric AS avg_30d
    FROM daily_low
    GROUP BY product_id
  ),
  computed AS (
    SELECT
      b.product_id,
      b.best_price AS current_best_price,
      COALESCE(a.avg_30d, b.best_price) AS avg_30d,
      bv.vendor_id AS best_vendor_id,
      CASE
        WHEN COALESCE(a.avg_30d, 0) > 0
          THEN GREATEST(0, (a.avg_30d - b.best_price) / a.avg_30d)::numeric
        ELSE 0::numeric
      END AS discount_pct
    FROM best b
    LEFT JOIN avg_30 a ON a.product_id = b.product_id
    LEFT JOIN best_vendor bv ON bv.product_id = b.product_id
  )
  INSERT INTO public.deal_scores (product_id, current_best_price, avg_30d, discount_pct, label, best_vendor_id, updated_at)
  SELECT
    product_id,
    current_best_price,
    avg_30d,
    discount_pct,
    CASE
      WHEN discount_pct >= 0.10 THEN 'great_deal'::deal_label
      WHEN current_best_price > avg_30d * 1.10 THEN 'overpriced'::deal_label
      ELSE 'fair'::deal_label
    END,
    best_vendor_id,
    now()
  FROM computed
  ON CONFLICT (product_id) DO UPDATE
    SET current_best_price = EXCLUDED.current_best_price,
        avg_30d = EXCLUDED.avg_30d,
        discount_pct = EXCLUDED.discount_pct,
        label = EXCLUDED.label,
        best_vendor_id = EXCLUDED.best_vendor_id,
        updated_at = EXCLUDED.updated_at;

  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END;
$$;

GRANT EXECUTE ON FUNCTION public.search_products(text, text, text, int) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recompute_deal_scores() TO service_role;
