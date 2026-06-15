
-- Product variants system
-- Each product can declare attribute axes (e.g. Storage, Condition, Color) and have
-- many concrete variants (one row per combination). Prices and price history attach
-- to variants. Existing products get auto-created default variants by the app layer.

-- 1. Attribute axes per product
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS attribute_axes jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.products.attribute_axes IS
  'Ordered list of variant axes: [{slug,name,values:[...]}]. Empty array means no variants.';

-- 2. Variants table
CREATE TABLE IF NOT EXISTS public.variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku text NOT NULL,
  attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  image_url text,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, sku)
);

GRANT SELECT ON public.variants TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.variants TO authenticated;
GRANT ALL ON public.variants TO service_role;

ALTER TABLE public.variants ENABLE ROW LEVEL SECURITY;

CREATE POLICY "variants are public readable"
  ON public.variants FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "admins manage variants"
  ON public.variants FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER variants_touch
  BEFORE UPDATE ON public.variants
  FOR EACH ROW EXECUTE FUNCTION public.regions_touch();

CREATE INDEX IF NOT EXISTS variants_product_idx ON public.variants(product_id);
CREATE INDEX IF NOT EXISTS variants_attributes_gin ON public.variants USING gin(attributes);
CREATE UNIQUE INDEX IF NOT EXISTS variants_one_default_per_product
  ON public.variants(product_id) WHERE is_default;

-- 3. Hook variant onto prices and price_history
ALTER TABLE public.prices
  ADD COLUMN IF NOT EXISTS variant_id uuid REFERENCES public.variants(id) ON DELETE CASCADE;
ALTER TABLE public.price_history
  ADD COLUMN IF NOT EXISTS variant_id uuid REFERENCES public.variants(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS prices_variant_idx ON public.prices(variant_id);
CREATE INDEX IF NOT EXISTS price_history_variant_idx ON public.price_history(variant_id);

-- Drop the old (product_id, vendor_id) unique constraint if it exists, since multiple
-- variants per product mean (product,vendor) is no longer unique.
DO $$
DECLARE
  con_name text;
BEGIN
  SELECT conname INTO con_name
  FROM pg_constraint
  WHERE conrelid = 'public.prices'::regclass
    AND contype = 'u'
    AND array_length(conkey, 1) = 2
    AND EXISTS (
      SELECT 1 FROM unnest(conkey) AS k
      JOIN pg_attribute a ON a.attrelid = 'public.prices'::regclass AND a.attnum = k
      WHERE a.attname IN ('product_id','vendor_id')
    )
  LIMIT 1;
  IF con_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.prices DROP CONSTRAINT %I', con_name);
  END IF;
END$$;

-- Ensure (variant_id, vendor_id) is unique so admins can upsert per-variant prices.
CREATE UNIQUE INDEX IF NOT EXISTS prices_variant_vendor_uniq
  ON public.prices(variant_id, vendor_id) WHERE variant_id IS NOT NULL;

-- 4. Propagate variant_id when recording history
CREATE OR REPLACE FUNCTION public.prices_record_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF (TG_OP = 'UPDATE' AND NEW.price_ghs IS DISTINCT FROM OLD.price_ghs) OR TG_OP = 'INSERT' THEN
    NEW.last_updated := now();
    INSERT INTO public.price_history (product_id, vendor_id, variant_id, price_ghs, recorded_at)
    VALUES (NEW.product_id, NEW.vendor_id, NEW.variant_id, NEW.price_ghs, now());
  END IF;
  RETURN NEW;
END;
$function$;
