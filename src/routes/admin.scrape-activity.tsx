import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import { Activity, Loader2, Check, X, ExternalLink, RefreshCw } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { adminFetch } from "@/lib/admin-fetch";
import { formatGHS } from "@/lib/format";

type SearchParams = { status?: "all" | "success" | "failed" | "needs_review" | "skipped" };
export const Route = createFileRoute("/admin/scrape-activity")({
  component: ScrapeActivity,
  validateSearch: (s: Record<string, unknown>): SearchParams => {
    const v = s.status;
    if (v === "success" || v === "failed" || v === "needs_review" || v === "skipped" || v === "all") return { status: v };
    return {};
  },
});

type Run = {
  id: string; target_id: string; product_id: string; vendor_id: string;
  started_at: string; finished_at: string | null;
  status: "success" | "failed" | "skipped" | "needs_review";
  engine_used: string | null;
  old_price_ghs: number | null; new_price_ghs: number | null;
  old_in_stock: boolean | null; new_in_stock: boolean | null;
  old_product_url: string | null; new_product_url: string | null;
  applied: boolean; error: string | null;
  products: { name: string; slug: string } | null;
  vendors: { name: string; slug: string } | null;
};

function statusBadge(s: Run["status"]) {
  if (s === "success") return <Badge className="bg-green-600/20 text-green-700 hover:bg-green-600/20">success</Badge>;
  if (s === "needs_review") return <Badge className="bg-amber-500/20 text-amber-700 hover:bg-amber-500/20">needs review</Badge>;
  if (s === "failed") return <Badge variant="destructive">failed</Badge>;
  return <Badge variant="outline">{s}</Badge>;
}

function ScrapeActivity() {
  const search = Route.useSearch();
  const [rows, setRows] = useState<Run[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "success" | "failed" | "needs_review" | "skipped">(search.status ?? "all");
  const [reviewing, setReviewing] = useState<string | null>(null);

  // Sync filter when the URL search param changes (e.g. deep-link from dashboard).
  useEffect(() => { if (search.status) setFilter(search.status); }, [search.status]);


  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ resource: "scrape_runs", limit: "200" });
      if (filter !== "all") params.set("status", filter);
      const r = await adminFetch<{ rows: Run[] }>(`/api/admin/resources?${params}`);
      setRows(r.rows);
    } catch (e) { toast.error((e as Error).message); }
    setLoading(false);
  }, [filter]);

  useEffect(() => { void load(); }, [load]);

  async function review(runId: string, action: "approve" | "reject") {
    setReviewing(runId);
    try {
      await adminFetch("/api/admin/scrape/review", { method: "POST", body: JSON.stringify({ runId, action }) });
      toast.success(action === "approve" ? "Approved & applied" : "Rejected");
      await load();
    } catch (e) { toast.error((e as Error).message); }
    setReviewing(null);
  }

  const last24h = rows.filter((r) => Date.parse(r.started_at) > Date.now() - 24 * 3600 * 1000);
  const kpiApplied = last24h.filter((r) => r.applied).length;
  const kpiNeedsReview = rows.filter((r) => r.status === "needs_review").length;
  const kpiFailed = last24h.filter((r) => r.status === "failed").length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Activity className="h-6 w-6" /> Scrape activity
          </h1>
          <p className="text-sm text-muted-foreground">Audit log of every automated price update.</p>
        </div>
        <div className="flex gap-2">
          <Select value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="success">Success</SelectItem>
              <SelectItem value="needs_review">Needs review</SelectItem>
              <SelectItem value="failed">Failed</SelectItem>
              <SelectItem value="skipped">Skipped</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={load}><RefreshCw className="h-4 w-4" /></Button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="p-3"><div className="text-xs text-muted-foreground">Runs (24h)</div><div className="text-2xl font-semibold">{last24h.length}</div></Card>
        <Card className="p-3"><div className="text-xs text-muted-foreground">Applied (24h)</div><div className="text-2xl font-semibold text-green-700">{kpiApplied}</div></Card>
        <Card className="p-3"><div className="text-xs text-muted-foreground">Needs review</div><div className="text-2xl font-semibold text-amber-700">{kpiNeedsReview}</div></Card>
        <Card className="p-3"><div className="text-xs text-muted-foreground">Failed (24h)</div><div className="text-2xl font-semibold text-destructive">{kpiFailed}</div></Card>
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
        ) : rows.length === 0 ? (
          <div className="p-6 text-sm text-muted-foreground">No scrape runs yet.</div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Product</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead>Engine</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Old → New</TableHead>
                <TableHead>Applied</TableHead>
                <TableHead>URL change</TableHead>
                <TableHead>Notes</TableHead>
                <TableHead className="text-right">Review</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const delta = r.old_price_ghs && r.new_price_ghs ? (r.new_price_ghs - r.old_price_ghs) / r.old_price_ghs : null;
                const urlChanged = r.new_product_url && r.old_product_url && r.new_product_url !== r.old_product_url;
                return (
                  <TableRow key={r.id}>
                    <TableCell className="text-xs whitespace-nowrap">{new Date(r.started_at).toLocaleString()}</TableCell>
                    <TableCell className="font-medium">{r.products?.name ?? "—"}</TableCell>
                    <TableCell>{r.vendors?.name ?? "—"}</TableCell>
                    <TableCell><Badge variant="outline">{r.engine_used ?? "—"}</Badge></TableCell>
                    <TableCell>{statusBadge(r.status)}</TableCell>
                    <TableCell className="text-xs">
                      {r.old_price_ghs != null ? formatGHS(r.old_price_ghs) : "—"}
                      {" → "}
                      {r.new_price_ghs != null ? formatGHS(r.new_price_ghs) : "—"}
                      {delta != null ? <span className={`ml-1 ${delta < 0 ? "text-green-700" : delta > 0 ? "text-amber-700" : ""}`}>({(delta * 100).toFixed(1)}%)</span> : null}
                    </TableCell>
                    <TableCell>{r.applied ? <Check className="h-4 w-4 text-green-700" /> : <X className="h-4 w-4 text-muted-foreground" />}</TableCell>
                    <TableCell>
                      {urlChanged ? (
                        <a href={r.new_product_url ?? "#"} target="_blank" rel="noreferrer" className="text-primary hover:underline inline-flex items-center gap-1 text-xs">
                          updated <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : <span className="text-xs text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground max-w-[200px] truncate" title={r.error ?? ""}>{r.error ?? ""}</TableCell>
                    <TableCell className="text-right space-x-1">
                      {r.status === "needs_review" ? (
                        <>
                          <Button size="sm" variant="outline" onClick={() => review(r.id, "approve")} disabled={reviewing === r.id}>
                            {reviewing === r.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => review(r.id, "reject")} disabled={reviewing === r.id}>
                            <X className="h-3 w-3" />
                          </Button>
                        </>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
