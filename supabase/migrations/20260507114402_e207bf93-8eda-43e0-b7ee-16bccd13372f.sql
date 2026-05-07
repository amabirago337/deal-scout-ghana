TRUNCATE TABLE
  public.scrape_runs,
  public.scrape_targets,
  public.price_alerts,
  public.click_events,
  public.price_history,
  public.deal_scores,
  public.prices,
  public.products,
  public.vendors,
  public.brands
RESTART IDENTITY CASCADE;