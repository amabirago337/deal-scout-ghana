/**
 * Format a number as Ghana Cedi (GHS).
 * Always use this for displaying prices.
 */
export function formatGHS(amount: number | string | null | undefined): string {
  if (amount === null || amount === undefined) return "—";
  const n = typeof amount === "string" ? parseFloat(amount) : amount;
  if (isNaN(n)) return "—";
  return new Intl.NumberFormat("en-GH", {
    style: "currency",
    currency: "GHS",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(n);
}

export function formatPercent(pct: number | string | null | undefined): string {
  if (pct === null || pct === undefined) return "—";
  const n = typeof pct === "string" ? parseFloat(pct) : pct;
  if (isNaN(n)) return "—";
  return `${(n * 100).toFixed(1)}%`;
}
