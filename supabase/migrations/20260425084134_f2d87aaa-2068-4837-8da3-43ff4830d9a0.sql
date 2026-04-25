-- Private settings table (single row) for infra secrets used by cron.
CREATE TABLE IF NOT EXISTS public.app_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
  recompute_bearer text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read app_settings" ON public.app_settings;
CREATE POLICY "Admins can read app_settings"
  ON public.app_settings FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins can write app_settings" ON public.app_settings;
CREATE POLICY "Admins can write app_settings"
  ON public.app_settings FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

INSERT INTO public.app_settings (id, recompute_bearer)
VALUES (true, NULL)
ON CONFLICT (id) DO NOTHING;

-- Security-definer helper used by the scheduled cron job. Returns NULL until
-- an admin populates the bearer via the admin UI.
CREATE OR REPLACE FUNCTION public.get_recompute_bearer()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT recompute_bearer FROM public.app_settings WHERE id = true;
$$;

REVOKE ALL ON FUNCTION public.get_recompute_bearer() FROM PUBLIC, anon, authenticated;

-- Reschedule the hourly recompute job to read its bearer from the helper.
DO $$
DECLARE job_id bigint;
BEGIN
  SELECT jobid INTO job_id FROM cron.job WHERE jobname = 'pricewise-recompute-deals-hourly';
  IF job_id IS NOT NULL THEN
    PERFORM cron.unschedule(job_id);
  END IF;
END $$;

SELECT cron.schedule(
  'pricewise-recompute-deals-hourly',
  '0 * * * *',
  $cron$
  SELECT net.http_post(
    url := 'https://project--e6511cb5-7225-4d68-80d2-9d597ada4f10.lovable.app/api/public/recompute-deals',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || COALESCE(public.get_recompute_bearer(), '')
    ),
    body := '{}'::jsonb
  ) AS request_id;
  $cron$
);