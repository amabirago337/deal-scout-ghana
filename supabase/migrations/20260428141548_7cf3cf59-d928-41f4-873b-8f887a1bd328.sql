-- Helper to (re)schedule the auto-scrape cron, callable only by admins.
CREATE OR REPLACE FUNCTION public.schedule_scrape_cron(_url text, _bearer text, _schedule text DEFAULT '0 */6 * * *')
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, cron, net
AS $$
DECLARE
  job_name text := 'auto-scrape-prices';
  cmd text;
  jid bigint;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  -- Unschedule existing job if present
  SELECT jobid INTO jid FROM cron.job WHERE jobname = job_name;
  IF jid IS NOT NULL THEN
    PERFORM cron.unschedule(jid);
  END IF;

  cmd := format(
    $cmd$ select net.http_post(url:=%L, headers:=%L::jsonb, body:='{}'::jsonb) $cmd$,
    _url,
    json_build_object('Authorization', 'Bearer ' || _bearer, 'Content-Type', 'application/json')::text
  );

  PERFORM cron.schedule(job_name, _schedule, cmd);
  RETURN job_name;
END;
$$;

CREATE OR REPLACE FUNCTION public.unschedule_scrape_cron()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, cron
AS $$
DECLARE jid bigint;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT jobid INTO jid FROM cron.job WHERE jobname = 'auto-scrape-prices';
  IF jid IS NULL THEN RETURN false; END IF;
  PERFORM cron.unschedule(jid);
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.scrape_cron_status()
RETURNS TABLE(jobname text, schedule text, active boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, cron
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  RETURN QUERY SELECT j.jobname, j.schedule, j.active FROM cron.job j WHERE j.jobname = 'auto-scrape-prices';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.schedule_scrape_cron(text, text, text) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.unschedule_scrape_cron() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.scrape_cron_status() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.schedule_scrape_cron(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.unschedule_scrape_cron() TO authenticated;
GRANT EXECUTE ON FUNCTION public.scrape_cron_status() TO authenticated;