
CREATE TABLE public.attribute_axes (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  default_values TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT ON public.attribute_axes TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.attribute_axes TO authenticated;
GRANT ALL ON public.attribute_axes TO service_role;

ALTER TABLE public.attribute_axes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view attribute axes" ON public.attribute_axes
  FOR SELECT USING (true);

CREATE POLICY "Admins can manage attribute axes" ON public.attribute_axes
  FOR ALL USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER attribute_axes_touch
  BEFORE UPDATE ON public.attribute_axes
  FOR EACH ROW EXECUTE FUNCTION public.brands_touch();

-- Seed a few common axes so the admin sees something useful immediately.
INSERT INTO public.attribute_axes (slug, name, default_values) VALUES
  ('condition', 'Condition', ARRAY['New','Used','Refurbished']),
  ('storage', 'Storage', ARRAY['64GB','128GB','256GB','512GB','1TB']),
  ('color', 'Color', ARRAY[]::text[]),
  ('ram', 'RAM', ARRAY['4GB','6GB','8GB','12GB','16GB'])
ON CONFLICT (slug) DO NOTHING;
