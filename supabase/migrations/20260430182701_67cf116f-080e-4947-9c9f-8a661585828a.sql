
CREATE TABLE public.brands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX brands_name_lower_idx ON public.brands (lower(name));

ALTER TABLE public.brands ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view brands"
  ON public.brands FOR SELECT
  USING (true);

CREATE POLICY "Admins can insert brands"
  ON public.brands FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can update brands"
  ON public.brands FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can delete brands"
  ON public.brands FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE OR REPLACE FUNCTION public.brands_touch()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

CREATE TRIGGER brands_touch_trg
BEFORE UPDATE ON public.brands
FOR EACH ROW EXECUTE FUNCTION public.brands_touch();

-- Seed from existing product brands
INSERT INTO public.brands (name, slug)
SELECT DISTINCT btrim(brand) AS name,
       lower(regexp_replace(btrim(brand), '[^a-zA-Z0-9]+', '-', 'g')) AS slug
FROM public.products
WHERE brand IS NOT NULL AND btrim(brand) <> ''
ON CONFLICT DO NOTHING;
