// Server-only scrape orchestrator. Never import from client code.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { scrape, type ScrapeResult } from "./scraper.server";

type Target = {
  id: string;
  product_id: string;
  vendor_id: string;
  variant_id: string | null;
  product_url: string;
  price_selector: string | null;
  stock_selector: string | null;
  engine: "auto" | "firecrawl" | "fetch";
};

export type RunSummary = {
  total: number;
  applied: number;
  needs_review: number;
  failed: number;
  skipped: number;
};

const MAX_SWING = 0.5; // 50%

async function loadTargets(targetIds?: string[]): Promise<Target[]> {
  let q = supabaseAdmin
    .from("scrape_targets")
    .select("id, product_id, vendor_id, variant_id, product_url, price_selector, stock_selector, engine")
    .eq("enabled", true);
  if (targetIds && targetIds.length) q = q.in("id", targetIds);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as Target[];
}

async function loadCurrentPrice(product_id: string, vendor_id: string, variant_id: string | null) {
  let q = supabaseAdmin
    .from("prices")
    .select("id, price_ghs, in_stock, product_url")
    .eq("product_id", product_id)
    .eq("vendor_id", vendor_id);
  q = variant_id ? q.eq("variant_id", variant_id) : q.is("variant_id", null);
  const { data } = await q.maybeSingle();
  return data;
}

function classify(
  result: ScrapeResult,
  oldPrice: number | null,
): { status: "success" | "failed" | "needs_review"; apply: boolean; reason?: string } {
  if (result.price == null || result.price <= 0) {
    return { status: "failed", apply: false, reason: "no_price_extracted" };
  }
  if (oldPrice != null && oldPrice > 0) {
    const swing = Math.abs(result.price - oldPrice) / oldPrice;
    if (swing > MAX_SWING) return { status: "needs_review", apply: false, reason: `swing_${(swing * 100).toFixed(0)}pct` };
  }
  return { status: "success", apply: true };
}

async function runOne(target: Target): Promise<"applied" | "needs_review" | "failed" | "skipped"> {
  const startedAt = new Date().toISOString();
  const current = await loadCurrentPrice(target.product_id, target.vendor_id, target.variant_id);
  const oldPrice = current?.price_ghs ?? null;
  const oldStock = current?.in_stock ?? null;
  const oldUrl = current?.product_url ?? null;

  let result: ScrapeResult | null = null;
  let errorMsg: string | null = null;
  try {
    result = await scrape({
      url: target.product_url,
      price_selector: target.price_selector,
      stock_selector: target.stock_selector,
      engine: target.engine,
    });
  } catch (e) {
    errorMsg = (e as Error).message.slice(0, 500);
  }

  const verdict = result ? classify(result, oldPrice) : { status: "failed" as const, apply: false, reason: errorMsg ?? "unknown" };
  let appliedFlag = false;

  if (result && verdict.apply) {
    // Only accept canonical_url if it points to the same path on the same host as the target.
    // Otherwise the scraper may have been misled by a related-products section and we'd
    // permanently corrupt the price row's product_url. Always prefer the target URL.
    let newUrl = target.product_url;
    if (result.canonical_url && result.canonical_url.startsWith("http")) {
      try {
        const a = new URL(result.canonical_url);
        const b = new URL(target.product_url);
        if (a.host === b.host && a.pathname === b.pathname) newUrl = result.canonical_url;
      } catch { /* ignore */ }
    }
    const newStock = result.in_stock ?? oldStock ?? true;
    const newPrice = result.price ?? oldPrice ?? 0;
    if (current) {
      const { error: upErr } = await supabaseAdmin
        .from("prices")
        .update({ price_ghs: newPrice, in_stock: newStock, product_url: newUrl })
        .eq("id", current.id);
      if (upErr) {
        errorMsg = (errorMsg ? errorMsg + "; " : "") + `apply_failed: ${upErr.message}`;
      } else {
        appliedFlag = true;
      }
    } else {
      // No existing price row — create one so the product becomes searchable.
      const { error: insErr } = await supabaseAdmin
        .from("prices")
        .insert({
          product_id: target.product_id,
          vendor_id: target.vendor_id,
          variant_id: target.variant_id,
          price_ghs: newPrice,
          in_stock: newStock,
          product_url: newUrl,
        } as never);
      if (insErr) {
        errorMsg = (errorMsg ? errorMsg + "; " : "") + `insert_failed: ${insErr.message}`;
      } else {
        appliedFlag = true;
      }
    }
  }

  // Update target
  const consecutiveBump = verdict.status === "failed" ? 1 : 0;
  const { data: t } = await supabaseAdmin.from("scrape_targets").select("consecutive_failures").eq("id", target.id).maybeSingle();
  const nextFail = verdict.status === "failed" ? (t?.consecutive_failures ?? 0) + consecutiveBump : 0;
  await supabaseAdmin.from("scrape_targets").update({
    last_scraped_at: new Date().toISOString(),
    last_status: verdict.status,
    last_price_ghs: result?.price ?? null,
    consecutive_failures: nextFail,
  }).eq("id", target.id);

  // Insert run
  await supabaseAdmin.from("scrape_runs").insert({
    target_id: target.id,
    product_id: target.product_id,
    vendor_id: target.vendor_id,
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    status: verdict.status,
    engine_used: result?.engine_used ?? null,
    old_price_ghs: oldPrice,
    new_price_ghs: result?.price ?? null,
    old_in_stock: oldStock,
    new_in_stock: result?.in_stock ?? null,
    old_product_url: oldUrl,
    new_product_url: result?.canonical_url ?? null,
    applied: appliedFlag,
    error: errorMsg ?? (verdict.reason && verdict.status !== "success" ? verdict.reason : null),
    raw_excerpt: result?.raw_excerpt ?? null,
  });

  if (verdict.status === "needs_review") return "needs_review";
  if (verdict.status === "failed") return "failed";
  return appliedFlag ? "applied" : "skipped";
}

async function processInBatches<T, R>(items: T[], size: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    const slice = items.slice(i, i + size);
    const r = await Promise.all(slice.map((it) => worker(it).catch(() => "failed" as unknown as R)));
    out.push(...r);
  }
  return out;
}

export async function runScrape(opts?: { targetIds?: string[]; vendorId?: string; productId?: string }): Promise<RunSummary> {
  let targets = await loadTargets(opts?.targetIds);
  if (opts?.vendorId) targets = targets.filter((t) => t.vendor_id === opts.vendorId);
  if (opts?.productId) targets = targets.filter((t) => t.product_id === opts.productId);

  const results = await processInBatches(targets, 3, runOne);
  const summary: RunSummary = {
    total: targets.length,
    applied: results.filter((r) => r === "applied").length,
    needs_review: results.filter((r) => r === "needs_review").length,
    failed: results.filter((r) => r === "failed").length,
    skipped: results.filter((r) => r === "skipped").length,
  };

  // Recompute deal scores so dashboards reflect new prices
  if (summary.applied > 0) {
    try { await supabaseAdmin.rpc("recompute_deal_scores"); } catch { /* ignore */ }
  }

  return summary;
}
