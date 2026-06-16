
-- 1. price_alerts: per-variant scoping
ALTER TABLE public.price_alerts
  ADD COLUMN IF NOT EXISTS variant_id uuid REFERENCES public.variants(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_price_alerts_variant ON public.price_alerts(variant_id);

-- 2. profiles: WhatsApp number
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS whatsapp_number text;

-- 3. saved_searches
CREATE TABLE IF NOT EXISTS public.saved_searches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  label text,
  query text NOT NULL,
  attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  category text,
  max_price_ghs numeric,
  active boolean NOT NULL DEFAULT true,
  notify_email boolean NOT NULL DEFAULT true,
  notify_whatsapp boolean NOT NULL DEFAULT false,
  last_notified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.saved_searches TO authenticated;
GRANT ALL ON public.saved_searches TO service_role;
ALTER TABLE public.saved_searches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own saved searches" ON public.saved_searches
  FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS idx_saved_searches_user ON public.saved_searches(user_id);
CREATE INDEX IF NOT EXISTS idx_saved_searches_active ON public.saved_searches(active) WHERE active;

CREATE OR REPLACE FUNCTION public.saved_searches_touch()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS trg_saved_searches_touch ON public.saved_searches;
CREATE TRIGGER trg_saved_searches_touch BEFORE UPDATE ON public.saved_searches
  FOR EACH ROW EXECUTE FUNCTION public.saved_searches_touch();

-- 4. notifications_queue
CREATE TABLE IF NOT EXISTS public.notifications_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('email','whatsapp')),
  recipient text NOT NULL,
  subject text,
  body text NOT NULL,
  link_url text,
  source text NOT NULL CHECK (source IN ('price_alert','saved_search')),
  source_id uuid,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed','skipped')),
  attempts int NOT NULL DEFAULT 0,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.notifications_queue TO service_role;
ALTER TABLE public.notifications_queue ENABLE ROW LEVEL SECURITY;
-- No anon/authenticated policies: queue is service-role only.
CREATE INDEX IF NOT EXISTS idx_notifications_queue_status ON public.notifications_queue(status, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_queue_user ON public.notifications_queue(user_id);

-- 5. scrape_targets: variant tagging
ALTER TABLE public.scrape_targets
  ADD COLUMN IF NOT EXISTS variant_id uuid REFERENCES public.variants(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_scrape_targets_variant ON public.scrape_targets(variant_id);
