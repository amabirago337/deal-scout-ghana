import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, useCallback, useMemo } from "react";
import { Plus, Search, Trash2, Pencil, Loader2, Tag, Upload, AlertTriangle, PackageX, CheckCircle2, XCircle, Bot, Settings } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { adminFetch } from "@/lib/admin-fetch";
import { formatGHS } from "@/lib/format";

export const Route = createFileRoute("/admin/prices")({ component: PricesAdmin });

type Price = {
  id: string; product_id: string; vendor_id: string; price_ghs: number;
  product_url: string; in_stock: boolean; last_updated: string;
  products: { name: string; slug: string } | null;
  vendors: { name: string; slug: string } | null;
};
type Lookup = { products: Array<{ id: string; name: string; slug: string; brand: string }>; vendors: Array<{ id: string; name: string; slug: string }> };

type Filters = "all" | "in_stock" | "out_of_stock" | "stale";

type FormState = {
  id?: string; product_id: string; vendor_id: string; variant_id: string; price_ghs: string;
  product_url: string; in_stock: boolean;
};
const blank: FormState = { product_id: "", vendor_id: "", variant_id: "", price_ghs: "", product_url: "", in_stock: true };
type VariantOption = { id: string; sku: string; attributes: Record<string, string>; is_default: boolean };

function PricesAdmin() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<Price[]>([]);
  const [total, setTotal] = useState(0);
  const [filter, setFilter] = useState<Filters>("all");
  const [productFilter, setProductFilter] = useState<string>("");
  const [vendorFilter, setVendorFilter] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [form, setForm] = useState<FormState>(blank);
  const [busy, setBusy] = useState(false);
  const [lookup, setLookup] = useState<Lookup>({ products: [], vendors: [] });
  const [scrapeKeys, setScrapeKeys] = useState<Set<string>>(new Set());
  const [variants, setVariants] = useState<VariantOption[]>([]);

  // Whenever the picked product changes, fetch its variants.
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
      const params = new URLSearchParams({ resource: "prices", limit: "200" });
      if (filter === "in_stock") params.set("in_stock", "true");
      if (filter === "out_of_stock") params.set("in_stock", "false");
      if (filter === "stale") params.set("stale", "1");
      if (productFilter) params.set("product_id", productFilter);
      if (vendorFilter) params.set("vendor_id", vendorFilter);
      const r = await adminFetch<{ rows: Price[]; total: number }>(`/api/admin/resources?${params}`);
      setRows(r.rows);
      setTotal(r.total);
    } catch (e) { toast.error((e as Error).message); }
    finally { setLoading(false); }
  }, [filter, productFilter, vendorFilter]);

  const loadScrapeKeys = useCallback(async () => {
    try {
      const r = await adminFetch<{ rows: Array<{ product_id: string; vendor_id: string }> }>(
        "/api/admin/resources?resource=scrape_targets&limit=500"
      );
      setScrapeKeys(new Set(r.rows.map((t) => `${t.product_id}:${t.vendor_id}`)));
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    void adminFetch<Lookup>("/api/admin/resources?resource=lookups").then(setLookup).catch(() => {});
    void loadScrapeKeys();
  }, [loadScrapeKeys]);

  // Refresh scrape-target badges when the tab regains focus (e.g. after editing
  // scrape targets in another tab / after returning from the targets page).
  useEffect(() => {
    const onFocus = () => { void loadScrapeKeys(); void load(); };
    const onVisible = () => { if (document.visibilityState === "visible") onFocus(); };
    const onStorage = (e: StorageEvent) => { if (e.key === "scrape_targets_changed") void loadScrapeKeys(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("storage", onStorage);
    };
  }, [loadScrapeKeys, load]);

  const productMap = useMemo(() => new Map(lookup.products.map((p) => [p.id, p])), [lookup.products]);
  const vendorMap = useMemo(() => new Map(lookup.vendors.map((v) => [v.id, v])), [lookup.vendors]);

  const openNew = () => { setForm(blank); setOpen(true); };
  const openEdit = (p: Price) => {
    setForm({
      id: p.id, product_id: p.product_id, vendor_id: p.vendor_id,
      variant_id: (p as Price & { variant_id?: string | null }).variant_id ?? "",
      price_ghs: String(p.price_ghs), product_url: p.product_url, in_stock: p.in_stock,
    });
    setOpen(true);
  };

  const save = async () => {
    setBusy(true);
    try {
      if (!form.product_id || !form.vendor_id) throw new Error("Pick product and vendor");
      if (variants.length > 0 && !form.variant_id) {
        throw new Error("This product has variants — pick the specific variant this price is for.");
      }
      const payload = {
        ...(form.id ? { id: form.id } : {}),
        product_id: form.product_id, vendor_id: form.vendor_id,
        variant_id: form.variant_id || null,
        price_ghs: Number(form.price_ghs), product_url: form.product_url.trim(), in_stock: form.in_stock,
      };
      if (!payload.price_ghs || payload.price_ghs <= 0) throw new Error("Price must be positive");
      await adminFetch("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "prices", action: form.id ? "update" : "create", payload }),
      });
      toast.success(form.id ? "Price updated" : "Price added");
      setOpen(false);
      await load();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this price entry?")) return;
    try {
      await adminFetch("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "prices", action: "delete", payload: { id } }),
      });
      toast.success("Deleted");
      await load();
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight"><Tag className="h-5 w-5 text-primary" /> Prices</h1>
          <p className="mt-1 text-sm text-muted-foreground">{total.toLocaleString()} entries</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setBulkOpen(true)}><Upload className="mr-1.5 h-4 w-4" /> Bulk import</Button>
          <Button onClick={openNew}><Plus className="mr-1.5 h-4 w-4" /> Add price</Button>
        </div>
      </div>

      <Card className="grid gap-3 p-3 sm:grid-cols-3">
        <Select value={filter} onValueChange={(v) => setFilter(v as Filters)}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All entries</SelectItem>
            <SelectItem value="in_stock">In stock only</SelectItem>
            <SelectItem value="out_of_stock">Out of stock</SelectItem>
            <SelectItem value="stale">Stale (&gt;7 days)</SelectItem>
          </SelectContent>
        </Select>
        <Select value={productFilter || "_all"} onValueChange={(v) => setProductFilter(v === "_all" ? "" : v)}>
          <SelectTrigger><SelectValue placeholder="Filter by product" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="_all">All products</SelectItem>
            {lookup.products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={vendorFilter || "_all"} onValueChange={(v) => setVendorFilter(v === "_all" ? "" : v)}>
          <SelectTrigger><SelectValue placeholder="Filter by vendor" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="_all">All vendors</SelectItem>
            {lookup.vendors.map((v) => <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead>Stock</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead>URL</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" /> Loading…</TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">No entries</TableCell></TableRow>
              ) : rows.map((p) => {
                const stale = new Date(p.last_updated).getTime() < Date.now() - 7 * 24 * 60 * 60 * 1000;
                return (
                  <TableRow key={p.id}>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-1.5">
                        <span>{p.products?.name ?? productMap.get(p.product_id)?.name ?? "—"}</span>
                        {scrapeKeys.has(`${p.product_id}:${p.vendor_id}`)
                          ? <Badge variant="outline" className="text-primary"><Bot className="mr-1 h-3 w-3" />Auto</Badge>
                          : <Badge variant="outline" className="text-muted-foreground">Manual</Badge>}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{p.vendors?.name ?? vendorMap.get(p.vendor_id)?.name ?? "—"}</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">{formatGHS(p.price_ghs)}</TableCell>
                    <TableCell>{p.in_stock ? <Badge variant="outline" className="text-success">In stock</Badge> : <Badge variant="outline" className="text-destructive"><PackageX className="mr-1 h-3 w-3" />OOS</Badge>}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {stale ? <span className="inline-flex items-center gap-1 text-warning"><AlertTriangle className="h-3 w-3" />{new Date(p.last_updated).toLocaleDateString()}</span> : new Date(p.last_updated).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="max-w-[180px] truncate text-xs"><a href={p.product_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">{p.product_url}</a></TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Configure scraper"
                        onClick={() => navigate({ to: "/admin/scrape-targets", search: { product_id: p.product_id, vendor_id: p.vendor_id, url: p.product_url } as never })}
                      >
                        <Settings className="h-4 w-4" />
                      </Button>
                      <Button size="icon" variant="ghost" onClick={() => openEdit(p)}><Pencil className="h-4 w-4" /></Button>
                      <Button size="icon" variant="ghost" className="text-destructive" onClick={() => remove(p.id)}><Trash2 className="h-4 w-4" /></Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>{form.id ? "Edit price" : "Add price"}</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Product" className="sm:col-span-2">
              <Select value={form.product_id} onValueChange={(v) => setForm({ ...form, product_id: v, variant_id: "" })}>
                <SelectTrigger><SelectValue placeholder="Pick product" /></SelectTrigger>
                <SelectContent>
                  {lookup.products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name} <span className="text-muted-foreground">({p.brand})</span></SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            {form.product_id && variants.length > 0 ? (
              <Field label="Variant *" className="sm:col-span-2">
                <Select value={form.variant_id} onValueChange={(v) => setForm({ ...form, variant_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Pick the variant this price is for" /></SelectTrigger>
                  <SelectContent>
                    {variants.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {Object.values(v.attributes ?? {}).join(" · ") || v.sku}
                        {v.is_default ? " (default)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="mt-1 text-xs text-muted-foreground">
                  Each vendor price must be tied to a specific variant (e.g. 256GB · New).
                </p>
              </Field>
            ) : null}
            <Field label="Vendor">
              <Select value={form.vendor_id} onValueChange={(v) => setForm({ ...form, vendor_id: v })}>
                <SelectTrigger><SelectValue placeholder="Pick vendor" /></SelectTrigger>
                <SelectContent>
                  {lookup.vendors.map((v) => <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Price (GHS)"><Input type="number" step="0.01" value={form.price_ghs} onChange={(e) => setForm({ ...form, price_ghs: e.target.value })} /></Field>
            <Field label="Product URL" className="sm:col-span-2"><Input value={form.product_url} onChange={(e) => setForm({ ...form, product_url: e.target.value })} placeholder="https://vendor.com/item" /></Field>
            <Field label="In stock" className="sm:col-span-2">
              <div className="flex items-center gap-2"><Switch checked={form.in_stock} onCheckedChange={(v) => setForm({ ...form, in_stock: v })} /><span className="text-sm text-muted-foreground">{form.in_stock ? "Available" : "Out of stock"}</span></div>
            </Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button onClick={save} disabled={busy}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{form.id ? "Save" : "Add"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <BulkImportDialog open={bulkOpen} onOpenChange={setBulkOpen} lookup={lookup} onDone={load} />
    </div>
  );
}

function BulkImportDialog({ open, onOpenChange, lookup, onDone }: {
  open: boolean; onOpenChange: (b: boolean) => void; lookup: Lookup; onDone: () => Promise<void>;
}) {
  const [csv, setCsv] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ updated: number; inserted: number; failed: number; errors: string[] } | null>(null);

  const submit = async () => {
    setBusy(true);
    setResult(null);
    try {
      const lines = csv.trim().split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
      if (lines.length === 0) throw new Error("Paste at least one CSV row");
      const header = lines[0].split(",").map((s) => s.trim().toLowerCase());
      const required = ["product_slug", "vendor_slug", "price_ghs", "product_url"];
      for (const r of required) if (!header.includes(r)) throw new Error(`Missing column: ${r}`);
      const idx = (k: string) => header.indexOf(k);
      const productBySlug = new Map(lookup.products.map((p) => [p.slug, p.id]));
      const vendorBySlug = new Map(lookup.vendors.map((v) => [v.slug, v.id]));
      const rows: Array<Record<string, unknown>> = [];
      const skipped: string[] = [];
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(",").map((s) => s.trim());
        const productSlug = cols[idx("product_slug")];
        const vendorSlug = cols[idx("vendor_slug")];
        const product_id = productBySlug.get(productSlug);
        const vendor_id = vendorBySlug.get(vendorSlug);
        if (!product_id) { skipped.push(`row ${i + 1}: unknown product "${productSlug}"`); continue; }
        if (!vendor_id) { skipped.push(`row ${i + 1}: unknown vendor "${vendorSlug}"`); continue; }
        const price_ghs = Number(cols[idx("price_ghs")]);
        const product_url = cols[idx("product_url")];
        const stockCol = idx("in_stock");
        const in_stock = stockCol >= 0 ? !["false", "0", "no", "n", "oos"].includes((cols[stockCol] ?? "true").toLowerCase()) : true;
        if (!price_ghs || price_ghs <= 0) { skipped.push(`row ${i + 1}: invalid price`); continue; }
        if (!product_url) { skipped.push(`row ${i + 1}: missing url`); continue; }
        rows.push({ product_id, vendor_id, price_ghs, product_url, in_stock });
      }
      if (rows.length === 0) throw new Error(`No valid rows. ${skipped.slice(0, 3).join("; ")}`);
      const r = await adminFetch<{ updated: number; inserted: number; failed: number; errors: string[] }>(
        "/api/admin/resources",
        { method: "POST", body: JSON.stringify({ resource: "prices", action: "bulk", payload: { rows } }) }
      );
      setResult({ ...r, errors: [...skipped, ...r.errors].slice(0, 20) });
      toast.success(`Inserted ${r.inserted}, updated ${r.updated}, failed ${r.failed}`);
      await onDone();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Bulk import prices</DialogTitle>
          <DialogDescription>
            Paste CSV with header row. Required columns: <code className="rounded bg-muted px-1">product_slug, vendor_slug, price_ghs, product_url</code>. Optional: <code className="rounded bg-muted px-1">in_stock</code>. Existing (product+vendor) rows are updated; new ones are inserted.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          rows={10}
          className="font-mono text-xs"
          placeholder={`product_slug,vendor_slug,price_ghs,product_url,in_stock\niphone-15-pro,jumia-gh,12500,https://jumia.com.gh/iphone-15-pro,true`}
          value={csv}
          onChange={(e) => setCsv(e.target.value)}
        />
        {result ? (
          <Card className="space-y-2 p-3 text-xs">
            <div className="flex gap-3">
              <span className="inline-flex items-center gap-1 text-success"><CheckCircle2 className="h-3.5 w-3.5" /> Inserted: {result.inserted}</span>
              <span className="inline-flex items-center gap-1 text-primary">Updated: {result.updated}</span>
              <span className="inline-flex items-center gap-1 text-destructive"><XCircle className="h-3.5 w-3.5" /> Failed: {result.failed}</span>
            </div>
            {result.errors.length > 0 && (
              <ul className="space-y-0.5 text-muted-foreground">
                {result.errors.map((e, i) => <li key={i}>• {e}</li>)}
              </ul>
            )}
          </Card>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>Close</Button>
          <Button onClick={submit} disabled={busy || !csv.trim()}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Import</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return <div className={className}><Label className="mb-1 block text-xs">{label}</Label>{children}</div>;
}
