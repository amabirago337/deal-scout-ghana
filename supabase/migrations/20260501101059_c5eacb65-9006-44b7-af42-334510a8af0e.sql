DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'scrape_targets_product_id_fkey') THEN
    ALTER TABLE public.scrape_targets ADD CONSTRAINT scrape_targets_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'scrape_targets_vendor_id_fkey') THEN
    ALTER TABLE public.scrape_targets ADD CONSTRAINT scrape_targets_vendor_id_fkey FOREIGN KEY (vendor_id) REFERENCES public.vendors(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'scrape_runs_target_id_fkey') THEN
    ALTER TABLE public.scrape_runs ADD CONSTRAINT scrape_runs_target_id_fkey FOREIGN KEY (target_id) REFERENCES public.scrape_targets(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'scrape_runs_product_id_fkey') THEN
    ALTER TABLE public.scrape_runs ADD CONSTRAINT scrape_runs_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'scrape_runs_vendor_id_fkey') THEN
    ALTER TABLE public.scrape_runs ADD CONSTRAINT scrape_runs_vendor_id_fkey FOREIGN KEY (vendor_id) REFERENCES public.vendors(id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_scrape_targets_product_id ON public.scrape_targets(product_id);
CREATE INDEX IF NOT EXISTS idx_scrape_targets_vendor_id ON public.scrape_targets(vendor_id);
CREATE INDEX IF NOT EXISTS idx_scrape_runs_target_id ON public.scrape_runs(target_id);
CREATE INDEX IF NOT EXISTS idx_scrape_runs_product_id ON public.scrape_runs(product_id);
CREATE INDEX IF NOT EXISTS idx_scrape_runs_vendor_id ON public.scrape_runs(vendor_id);

NOTIFY pgrst, 'reload schema';