
-- 1. New categories table
CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view categories" ON public.categories FOR SELECT USING (true);
CREATE POLICY "Admins can insert categories" ON public.categories FOR INSERT TO authenticated WITH CHECK (has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can update categories" ON public.categories FOR UPDATE TO authenticated USING (has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can delete categories" ON public.categories FOR DELETE TO authenticated USING (has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.categories_touch() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

CREATE TRIGGER categories_touch_updated_at BEFORE UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.categories_touch();

-- 2. Seed default categories from the prior enum
INSERT INTO public.categories (name, slug, sort_order) VALUES
  ('Phones', 'phones', 10),
  ('TVs', 'tvs', 20),
  ('Laptops', 'laptops', 30),
  ('Audio', 'audio', 40),
  ('Appliances', 'appliances', 50)
ON CONFLICT (slug) DO NOTHING;

-- 3. Convert products.category to text and drop the enum
ALTER TABLE public.products ALTER COLUMN category TYPE text USING category::text;
DROP TYPE IF EXISTS public.product_category;

-- 4. Update search_products to accept text instead of enum
CREATE OR REPLACE FUNCTION public.search_products(q text, category_filter text DEFAULT NULL::text, brand_filter text DEFAULT NULL::text, result_limit integer DEFAULT 200)
 RETURNS TABLE(id uuid, score real)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
  WITH base AS (
    SELECT p.id,
      CASE WHEN q IS NULL OR length(trim(q)) = 0 THEN 0::real
        ELSE GREATEST(extensions.similarity(p.name, q), extensions.similarity(p.brand, q) * 0.6)
      END AS score
    FROM public.products p
    WHERE (category_filter IS NULL OR p.category = category_filter)
      AND (brand_filter IS NULL OR p.brand = brand_filter)
      AND (q IS NULL OR length(trim(q)) = 0
        OR p.name ILIKE '%' || q || '%'
        OR p.brand ILIKE '%' || q || '%'
        OR extensions.similarity(p.name, q) > 0.2
        OR extensions.similarity(p.brand, q) > 0.3)
  )
  SELECT id, score FROM base ORDER BY score DESC, id LIMIT result_limit;
$function$;
