
-- 1) Multi-category support for products
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS categories text[] NOT NULL DEFAULT '{}';

UPDATE public.products
  SET categories = ARRAY[category]
  WHERE category IS NOT NULL AND category <> '' AND (categories = '{}' OR categories IS NULL);

CREATE INDEX IF NOT EXISTS products_categories_gin ON public.products USING gin(categories);

-- Update search_products to also match the categories array
CREATE OR REPLACE FUNCTION public.search_products(q text, category_filter text DEFAULT NULL::text, brand_filter text DEFAULT NULL::text, result_limit integer DEFAULT 200)
 RETURNS TABLE(id uuid, score real)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
  WITH base AS (
    SELECT p.id,
      CASE WHEN q IS NULL OR length(trim(q)) = 0 THEN 0::real
        ELSE GREATEST(extensions.similarity(p.name, q), extensions.similarity(p.brand, q) * 0.6)
      END AS score
    FROM public.products p
    WHERE (category_filter IS NULL OR p.category = category_filter OR category_filter = ANY(p.categories))
      AND (brand_filter IS NULL OR p.brand = brand_filter)
      AND (q IS NULL OR length(trim(q)) = 0
        OR p.name ILIKE '%' || q || '%'
        OR p.brand ILIKE '%' || q || '%'
        OR extensions.similarity(p.name, q) > 0.2
        OR extensions.similarity(p.brand, q) > 0.3)
  )
  SELECT id, score FROM base ORDER BY score DESC, id LIMIT result_limit;
$function$;

-- 2) Vendor extra fields
ALTER TABLE public.vendors
  ADD COLUMN IF NOT EXISTS region text,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS map_url text;

-- 3) Regions lookup table (dynamic, like brands/categories)
CREATE TABLE IF NOT EXISTS public.regions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.regions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can view regions" ON public.regions;
CREATE POLICY "Anyone can view regions" ON public.regions FOR SELECT USING (true);

DROP POLICY IF EXISTS "Admins can insert regions" ON public.regions;
CREATE POLICY "Admins can insert regions" ON public.regions FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins can update regions" ON public.regions;
CREATE POLICY "Admins can update regions" ON public.regions FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins can delete regions" ON public.regions;
CREATE POLICY "Admins can delete regions" ON public.regions FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.regions_touch()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

DROP TRIGGER IF EXISTS regions_touch ON public.regions;
CREATE TRIGGER regions_touch BEFORE UPDATE ON public.regions
  FOR EACH ROW EXECUTE FUNCTION public.regions_touch();
