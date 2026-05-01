// Server-only scraping utilities. Never import from client code.
import { parse } from "node-html-parser";

export type ScrapeResult = {
  price: number | null;
  in_stock: boolean | null;
  canonical_url: string | null;
  engine_used: "firecrawl" | "fetch";
  raw_excerpt: string;
};

export type ScrapeInput = {
  url: string;
  price_selector?: string | null;
  stock_selector?: string | null;
  engine: "auto" | "firecrawl" | "fetch";
};

const NUM_RE = /([0-9][0-9,]*\.?[0-9]*)/;

function parseNumber(text: string | null | undefined): number | null {
  if (!text) return null;
  const m = String(text).replace(/\s/g, "").match(NUM_RE);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

async function scrapeWithFirecrawl(input: ScrapeInput): Promise<ScrapeResult> {
  const apiKey = process.env.FIRECRAWL_API_KEY;
  if (!apiKey) throw new Error("FIRECRAWL_API_KEY missing");

  const res = await fetch("https://api.firecrawl.dev/v2/scrape", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      url: input.url,
      formats: [
        "markdown",
        {
          type: "json",
          prompt:
            "Extract ONLY the price of the MAIN product featured on this page (the product matching the page URL/title). Do NOT use prices from 'related products', 'you may also like', 'recommended', 'recently viewed', cross-sell sections, accessories, or any product card other than the main product. Return the price as a plain number in Ghana Cedis (GHS) with no currency symbol or thousands separators. If a discounted/sale price is shown for the main product, use that. Also return whether the main product is in stock as a boolean. Return null if you cannot confidently identify the main product price.",
          schema: {
            type: "object",
            properties: {
              price_ghs: { type: ["number", "null"] },
              in_stock: { type: ["boolean", "null"] },
            },
          },
        },
      ],
      onlyMainContent: true,
    }),
  });

  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`firecrawl_${res.status}: ${t.slice(0, 200)}`);
  }
  const body = (await res.json()) as {
    data?: {
      json?: { price_ghs?: number | null; in_stock?: boolean | null; canonical_url?: string | null };
      markdown?: string;
    };
    json?: { price_ghs?: number | null; in_stock?: boolean | null; canonical_url?: string | null };
    markdown?: string;
  };
  const j = body.data?.json ?? body.json ?? {};
  const md = body.data?.markdown ?? body.markdown ?? "";
  return {
    price: typeof j.price_ghs === "number" ? j.price_ghs : null,
    in_stock: typeof j.in_stock === "boolean" ? j.in_stock : null,
    canonical_url: j.canonical_url ?? null,
    engine_used: "firecrawl",
    raw_excerpt: md.slice(0, 500),
  };
}

async function scrapeWithFetch(input: ScrapeInput): Promise<ScrapeResult> {
  const res = await fetch(input.url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (compatible; PriceWiseGH-Bot/1.0; +https://pricewise.gh/bot)",
      Accept: "text/html,application/xhtml+xml",
    },
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`fetch_${res.status}`);
  const html = await res.text();
  const root = parse(html);

  let priceText: string | null = null;
  if (input.price_selector) {
    const el = root.querySelector(input.price_selector);
    priceText = el?.text ?? null;
  }
  // Fallback: look for og:price meta or schema.org price
  if (!priceText) {
    const meta = root.querySelector('meta[property="product:price:amount"], meta[itemprop="price"]');
    priceText = meta?.getAttribute("content") ?? null;
  }
  if (!priceText) {
    const ld = root.querySelectorAll('script[type="application/ld+json"]');
    for (const s of ld) {
      try {
        const j = JSON.parse(s.text) as unknown;
        const candidates: unknown[] = Array.isArray(j) ? j : [j];
        for (const c of candidates) {
          const offer = (c as { offers?: { price?: unknown } | Array<{ price?: unknown }> })?.offers;
          const priceVal = Array.isArray(offer) ? offer[0]?.price : (offer as { price?: unknown })?.price;
          if (priceVal != null) { priceText = String(priceVal); break; }
        }
        if (priceText) break;
      } catch { /* ignore */ }
    }
  }
  const price = parseNumber(priceText);

  let in_stock: boolean | null = null;
  if (input.stock_selector) {
    const el = root.querySelector(input.stock_selector);
    if (el) {
      const t = el.text.toLowerCase();
      if (/out\s*of\s*stock|sold\s*out|unavailable/.test(t)) in_stock = false;
      else if (/in\s*stock|available|add\s*to\s*cart/.test(t)) in_stock = true;
    }
  }
  if (in_stock === null) {
    const meta = root.querySelector('meta[property="product:availability"], link[itemprop="availability"]');
    const v = (meta?.getAttribute("content") ?? meta?.getAttribute("href") ?? "").toLowerCase();
    if (v.includes("instock") || v.includes("in_stock")) in_stock = true;
    else if (v.includes("outofstock") || v.includes("out_of_stock") || v.includes("soldout")) in_stock = false;
  }

  const canonical = root.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? null;

  return {
    price,
    in_stock,
    canonical_url: canonical,
    engine_used: "fetch",
    raw_excerpt: html.slice(0, 500),
  };
}

export async function scrape(input: ScrapeInput): Promise<ScrapeResult> {
  if (input.engine === "firecrawl") return scrapeWithFirecrawl(input);
  if (input.engine === "fetch") return scrapeWithFetch(input);
  // auto: firecrawl primary, fetch fallback
  try {
    const r = await scrapeWithFirecrawl(input);
    if (r.price != null) return r;
    // Firecrawl returned nothing useful — try fallback
    return await scrapeWithFetch(input);
  } catch {
    return await scrapeWithFetch(input);
  }
}
