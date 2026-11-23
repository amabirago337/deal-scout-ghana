// These pages render public catalog data. Keep browser revalidation separate from CDN freshness.
export function catalogPageHeaders() {
  return {
    "Cache-Control": "public, max-age=0, must-revalidate",
    "Vercel-CDN-Cache-Control": "public, s-maxage=120, stale-while-revalidate=300",
  };
}
