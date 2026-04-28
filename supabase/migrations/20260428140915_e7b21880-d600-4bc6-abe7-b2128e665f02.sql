-- Enum for scrape status
DO $$ BEGIN
  CREATE TYPE public.scrape_status AS ENUM ('success','failed','skipped','needs_review');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- scrape_targets
CREATE TABLE public.scrape_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL,
  vendor_id uuid NOT NULL,
  product_url text NOT NULL,
  price_selector text,
  stock_selector text,
  engine text NOT NULL DEFAULT 'auto',
  enabled boolean NOT NULL DEFAULT true,
  last_scraped_at timestamptz,
  last_status public.scrape_status,
  last_price_ghs numeric,
  consecutive_failures integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, vendor_id),
  CHECK (engine IN ('auto','firecrawl','fetch'))
);

ALTER TABLE public.scrape_targets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage scrape_targets"
  ON public.scrape_targets FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'))
  WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE INDEX scrape_targets_enabled_idx ON public.scrape_targets (enabled) WHERE enabled;
CREATE INDEX scrape_targets_vendor_idx ON public.scrape_targets (vendor_id);

-- scrape_runs (audit)
CREATE TABLE public.scrape_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_id uuid NOT NULL REFERENCES public.scrape_targets(id) ON DELETE CASCADE,
  product_id uuid NOT NULL,
  vendor_id uuid NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status public.scrape_status NOT NULL DEFAULT 'failed',
  engine_used text,
  old_price_ghs numeric,
  new_price_ghs numeric,
  old_in_stock boolean,
  new_in_stock boolean,
  old_product_url text,
  new_product_url text,
  applied boolean NOT NULL DEFAULT false,
  error text,
  raw_excerpt text
);

ALTER TABLE public.scrape_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins read scrape_runs"
  ON public.scrape_runs FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin'));

-- (no insert/update/delete policy → only service role can write)

CREATE INDEX scrape_runs_started_idx ON public.scrape_runs (started_at DESC);
CREATE INDEX scrape_runs_status_idx ON public.scrape_runs (status);
CREATE INDEX scrape_runs_target_idx ON public.scrape_runs (target_id);

-- updated_at trigger for scrape_targets
CREATE OR REPLACE FUNCTION public.scrape_targets_touch()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

CREATE TRIGGER scrape_targets_touch_trg
BEFORE UPDATE ON public.scrape_targets
FOR EACH ROW EXECUTE FUNCTION public.scrape_targets_touch();