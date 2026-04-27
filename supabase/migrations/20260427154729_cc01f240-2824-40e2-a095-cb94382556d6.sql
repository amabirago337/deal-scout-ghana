
DROP VIEW IF EXISTS public.public_site_settings;
CREATE VIEW public.public_site_settings WITH (security_invoker = true) AS
SELECT trending_count, site_tagline, footer_links, featured_categories, updated_at
FROM public.app_settings WHERE id = true;

-- Anyone can read this view (the underlying app_settings is admin-only thanks to RLS,
-- but we want the storefront to read non-secret config fields)
GRANT SELECT ON public.public_site_settings TO anon, authenticated;

-- Allow anon/authenticated to bypass RLS just for these specific columns by using
-- a security-definer helper function instead. Simpler approach: relax SELECT on
-- non-bearer columns of app_settings via an anon-readable helper.
CREATE OR REPLACE FUNCTION public.get_public_site_settings()
RETURNS TABLE (trending_count INT, site_tagline TEXT, footer_links JSONB, featured_categories JSONB, updated_at TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT trending_count, site_tagline, footer_links, featured_categories, updated_at
  FROM public.app_settings WHERE id = true;
$$;

REVOKE ALL ON FUNCTION public.get_public_site_settings() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_site_settings() TO anon, authenticated;
