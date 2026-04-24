
-- Move pg_trgm to extensions schema
CREATE SCHEMA IF NOT EXISTS extensions;
ALTER EXTENSION pg_trgm SET SCHEMA extensions;
GRANT USAGE ON SCHEMA extensions TO anon, authenticated, service_role;

-- Tighten click_events insert: require a real product+vendor pair (FKs already enforce this,
-- but the linter flags WITH CHECK (true) — make the predicate explicit)
DROP POLICY IF EXISTS "Anyone can log clicks" ON public.click_events;
CREATE POLICY "Anyone can log clicks" ON public.click_events
  FOR INSERT
  WITH CHECK (
    product_id IS NOT NULL
    AND vendor_id IS NOT NULL
    AND (user_id IS NULL OR user_id = auth.uid())
  );
