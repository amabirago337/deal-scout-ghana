import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import { Plus, Pencil, Trash2, Loader2, Bot, Play, ExternalLink } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { adminFetch } from "@/lib/admin-fetch";
import { formatGHS } from "@/lib/format";

type SearchParams = { product_id?: string; vendor_id?: string; url?: string };
export const Route = createFileRoute("/admin/scrape-targets")({
  component: ScrapeTargetsAdmin,
  validateSearch: (s: Record<string, unknown>): SearchParams => ({
    product_id: typeof s.product_id === "string" ? s.product_id : undefined,
    vendor_id: typeof s.vendor_id === "string" ? s.vendor_id : undefined,
    url: typeof s.url === "string" ? s.url : undefined,
  }),
});

type Target = {
  id: string; product_id: string; vendor_id: string;
  variant_id: string | null;
  product_url: string; price_selector: string | null; stock_selector: string | null;
  engine: "auto" | "firecrawl" | "fetch"; enabled: boolean;
  last_scraped_at: string | null; last_status: string | null;
  last_price_ghs: number | null; consecutive_failures: number;
  products: { name: string; slug: string } | null;
  vendors: { name: string; slug: string } | null;
};
type Lookup = { products: Array<{ id: string; name: string }>; vendors: Array<{ id: string; name: string }> };
type VariantOption = { id: string; sku: string; attributes: Record<string, string>; is_default: boolean };
type Form = { id?: string; product_id: string; vendor_id: string; variant_id: string; product_url: string; price_selector: string; stock_selector: string; engine: "auto" | "firecrawl" | "fetch"; enabled: boolean };
const blank: Form = { product_id: "", vendor_id: "", variant_id: "", product_url: "", price_selector: "", stock_selector: "", engine: "auto", enabled: true };

function statusBadge(s: string | null) {
  if (!s) return <Badge variant="outline">never</Badge>;
  if (s === "success") return <Badge className="bg-green-600/20 text-green-700 hover:bg-green-600/20">success</Badge>;
  if (s === "needs_review") return <Badge className="bg-amber-500/20 text-amber-700 hover:bg-amber-500/20">needs review</Badge>;
  if (s === "failed") return <Badge variant="destructive">failed</Badge>;
  return <Badge variant="outline">{s}</Badge>;
}

function ScrapeTargetsAdmin() {
  const search = Route.useSearch();
  const [rows, setRows] = useState<Target[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Form>(blank);
  const [busy, setBusy] = useState(false);
  const [scrapingId, setScrapingId] = useState<string | null>(null);
  const [scrapingAll, setScrapingAll] = useState(false);
  const [lookup, setLookup] = useState<Lookup>({ products: [], vendors: [] });
  const [variants, setVariants] = useState<VariantOption[]>([]);

  // Load variants whenever the selected product changes
  useEffect(() => {
    if (!form.product_id) { setVariants([]); return; }
    let active = true;
    void adminFetch<{ rows: VariantOption[] }>(`/api/admin/resources?resource=variants&product_id=${form.product_id}&limit=200`)
      .then((r) => { if (active) setVariants(r.rows ?? []); })
      .catch(() => { if (active) setVariants([]); });
    return () => { active = false; };
  }, [form.product_id]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await adminFetch<{ rows: Target[] }>("/api/admin/resources?resource=scrape_targets&limit=200");
      setRows(r.rows);
    } catch (e) { toast.error((e as Error).message); }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    void adminFetch<Lookup>("/api/admin/resources?resource=lookups").then(setLookup).catch(() => null);
  }, [load]);

  // Deep-link prefill from /admin/prices "Configure scraper"
  useEffect(() => {
    if (loading) return;
    if (!search.product_id || !search.vendor_id) return;
    const existing = rows.find((t) => t.product_id === search.product_id && t.vendor_id === search.vendor_id);
    if (existing) {
      openEdit(existing);
    } else {
      setForm({ ...blank, product_id: search.product_id, vendor_id: search.vendor_id, product_url: search.url ?? "" });
      setOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, search.product_id, search.vendor_id, search.url]);

  function openNew() { setForm(blank); setOpen(true); }
  function openEdit(t: Target) {
    setForm({
      id: t.id, product_id: t.product_id, vendor_id: t.vendor_id,
      variant_id: t.variant_id ?? "",
      product_url: t.product_url,
      price_selector: t.price_selector ?? "", stock_selector: t.stock_selector ?? "",
      engine: t.engine, enabled: t.enabled,
    });
    setOpen(true);
  }

  async function save() {
    if (!form.product_id || !form.vendor_id || !form.product_url) {
      toast.error("Product, vendor and URL are required"); return;
    }
    if (variants.length > 0 && !form.variant_id) {
      toast.error("This product has variants — tag the variant this URL sells.");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        ...(form.id ? { id: form.id } : {}),
        product_id: form.product_id, vendor_id: form.vendor_id,
        variant_id: form.variant_id || null,
        product_url: form.product_url,
        price_selector: form.price_selector || null,
        stock_selector: form.stock_selector || null,
        engine: form.engine, enabled: form.enabled,
      };
      await adminFetch("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "scrape_targets", action: form.id ? "update" : "create", payload }),
      });
      toast.success("Saved"); setOpen(false); await load();
      try { localStorage.setItem("scrape_targets_changed", String(Date.now())); } catch { /* ignore */ }
    } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  }

  async function remove(id: string) {
    if (!confirm("Delete this scrape target?")) return;
    try {
      await adminFetch("/api/admin/resources", { method: "POST", body: JSON.stringify({ resource: "scrape_targets", action: "delete", payload: { id } }) });
      toast.success("Deleted"); await load();
      try { localStorage.setItem("scrape_targets_changed", String(Date.now())); } catch { /* ignore */ }
    } catch (e) { toast.error((e as Error).message); }
  }

  async function scrapeOne(id: string) {
    setScrapingId(id);
    try {
      const r = await adminFetch<{ summary: { applied: number; needs_review: number; failed: number } }>(
        "/api/admin/scrape/run", { method: "POST", body: JSON.stringify({ targetIds: [id] }) }
      );
      const { applied, needs_review, failed } = r.summary;
      if (applied) toast.success(`Applied ${applied} update`);
      else if (needs_review) toast.warning("Result needs review (large price swing)");
      else if (failed) toast.error("Scrape failed");
      else toast.info("No changes");
      await load();
    } catch (e) { toast.error((e as Error).message); }
    setScrapingId(null);
  }

  async function scrapeAll() {
    setScrapingAll(true);
    try {
      const r = await adminFetch<{ summary: { total: number; applied: number; needs_review: number; failed: number } }>(
        "/api/admin/scrape/run", { method: "POST", body: JSON.stringify({}) }
      );
      const { total, applied, needs_review, failed } = r.summary;
      toast.success(`Scraped ${total}: ${applied} applied, ${needs_review} need review, ${failed} failed`);
      await load();
    } catch (e) { toast.error((e as Error).message); }
    setScrapingAll(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Bot className="h-6 w-6" /> Scrape targets
          </h1>
          <p className="text-sm text-muted-foreground">One row per vendor product. The system auto-fetches the price from each URL.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={scrapeAll} disabled={scrapingAll}>
            {scrapingAll ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}
            Scrape all enabled
          </Button>
          <Button onClick={openNew}><Plus className="mr-2 h-4 w-4" /> Add target</Button>
        </div>
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
        ) : rows.length === 0 ? (
          <div className="p-6 text-sm text-muted-foreground">No scrape targets yet. Add one to start automating price updates.</div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead>URL</TableHead>
                <TableHead>Engine</TableHead>
                <TableHead>Enabled</TableHead>
                <TableHead>Last status</TableHead>
                <TableHead>Last scraped</TableHead>
                <TableHead>Last price</TableHead>
                <TableHead>Fails</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="font-medium">{t.products?.name ?? "—"}</TableCell>
                  <TableCell>{t.vendors?.name ?? "—"}</TableCell>
                  <TableCell className="max-w-[260px] truncate">
                    <a href={t.product_url} target="_blank" rel="noreferrer" className="text-primary hover:underline inline-flex items-center gap-1">
                      <span className="truncate">{t.product_url}</span><ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  </TableCell>
                  <TableCell><Badge variant="outline">{t.engine}</Badge></TableCell>
                  <TableCell>{t.enabled ? <Badge>on</Badge> : <Badge variant="outline">off</Badge>}</TableCell>
                  <TableCell>{statusBadge(t.last_status)}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{t.last_scraped_at ? new Date(t.last_scraped_at).toLocaleString() : "—"}</TableCell>
                  <TableCell>{t.last_price_ghs != null ? formatGHS(t.last_price_ghs) : "—"}</TableCell>
                  <TableCell>{t.consecutive_failures > 0 ? <Badge variant="destructive">{t.consecutive_failures}</Badge> : "0"}</TableCell>
                  <TableCell className="text-right space-x-1">
                    <Button size="sm" variant="ghost" onClick={() => scrapeOne(t.id)} disabled={scrapingId === t.id}>
                      {scrapingId === t.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => openEdit(t)}><Pencil className="h-4 w-4" /></Button>
                    <Button size="sm" variant="ghost" onClick={() => remove(t.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit scrape target" : "New scrape target"}</DialogTitle>
            <DialogDescription>Configure how the system scrapes this vendor's product page.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Product</Label>
                <Select value={form.product_id} onValueChange={(v) => setForm({ ...form, product_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Select product" /></SelectTrigger>
                  <SelectContent className="max-h-72">
                    {lookup.products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Vendor</Label>
                <Select value={form.vendor_id} onValueChange={(v) => setForm({ ...form, vendor_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Select vendor" /></SelectTrigger>
                  <SelectContent className="max-h-72">
                    {lookup.vendors.map((v) => <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {form.product_id && variants.length > 0 ? (
              <div>
                <Label>Variant *</Label>
                <Select value={form.variant_id} onValueChange={(v) => setForm({ ...form, variant_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Pick the variant this URL sells" /></SelectTrigger>
                  <SelectContent className="max-h-72">
                    {variants.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {Object.values(v.attributes ?? {}).join(" · ") || v.sku}
                        {v.is_default ? " (default)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="mt-1 text-xs text-muted-foreground">
                  Scraped prices are attached to the variant you tag here.
                </p>
              </div>
            ) : null}
            <div>
              <Label>Product URL</Label>
              <Input value={form.product_url} onChange={(e) => setForm({ ...form, product_url: e.target.value })} placeholder="https://vendor.com/product/abc" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Price CSS selector (optional)</Label>
                <Input value={form.price_selector} onChange={(e) => setForm({ ...form, price_selector: e.target.value })} placeholder=".price-now" />
              </div>
              <div>
                <Label>Stock CSS selector (optional)</Label>
                <Input value={form.stock_selector} onChange={(e) => setForm({ ...form, stock_selector: e.target.value })} placeholder=".availability" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 items-end">
              <div>
                <Label>Engine</Label>
                <Select value={form.engine} onValueChange={(v) => setForm({ ...form, engine: v as Form["engine"] })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Auto (Firecrawl + fallback)</SelectItem>
                    <SelectItem value="firecrawl">Firecrawl only</SelectItem>
                    <SelectItem value="fetch">Plain fetch</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-2">
                <Switch checked={form.enabled} onCheckedChange={(v) => setForm({ ...form, enabled: v })} id="enabled-sw" />
                <Label htmlFor="enabled-sw">Enabled</Label>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={save} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
