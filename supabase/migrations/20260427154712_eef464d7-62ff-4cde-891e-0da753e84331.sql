
-- Extend app_settings with site-wide configuration
ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS trending_count INT NOT NULL DEFAULT 6,
  ADD COLUMN IF NOT EXISTS site_tagline TEXT NOT NULL DEFAULT 'Compare prices across Ghana''s top vendors',
  ADD COLUMN IF NOT EXISTS footer_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS featured_categories JSONB NOT NULL DEFAULT '["phones","tvs","laptops","audio","appliances"]'::jsonb;

-- Anyone can READ (non-secret) site settings; bearer is hidden via column-level grant approach (we'll just expose via public view)
CREATE OR REPLACE VIEW public.public_site_settings AS
SELECT trending_count, site_tagline, footer_links, featured_categories, updated_at
FROM public.app_settings WHERE id = true;

GRANT SELECT ON public.public_site_settings TO anon, authenticated;

-- Admin-write RLS policies on products / vendors / prices / price_history
-- Existing public SELECT policies remain; we add INSERT/UPDATE/DELETE for admins only.

-- products
CREATE POLICY "Admins can insert products" ON public.products
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can update products" ON public.products
  FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can delete products" ON public.products
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- vendors
CREATE POLICY "Admins can insert vendors" ON public.vendors
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can update vendors" ON public.vendors
  FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can delete vendors" ON public.vendors
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- prices
CREATE POLICY "Admins can insert prices" ON public.prices
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can update prices" ON public.prices
  FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can delete prices" ON public.prices
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- price_history
CREATE POLICY "Admins can insert price_history" ON public.price_history
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can delete price_history" ON public.price_history
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- click_events: allow admins to read (currently no SELECT policy)
CREATE POLICY "Admins can read click_events" ON public.click_events
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- profiles: allow admins to read all profiles (needed for user management UI)
CREATE POLICY "Admins can view all profiles" ON public.profiles
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Trigger to auto-update prices.last_updated AND insert into price_history when price changes
CREATE OR REPLACE FUNCTION public.prices_record_history()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (TG_OP = 'UPDATE' AND NEW.price_ghs IS DISTINCT FROM OLD.price_ghs) OR TG_OP = 'INSERT' THEN
    NEW.last_updated := now();
    INSERT INTO public.price_history (product_id, vendor_id, price_ghs, recorded_at)
    VALUES (NEW.product_id, NEW.vendor_id, NEW.price_ghs, now());
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prices_history_trg ON public.prices;
CREATE TRIGGER prices_history_trg
  BEFORE INSERT OR UPDATE ON public.prices
  FOR EACH ROW EXECUTE FUNCTION public.prices_record_history();
