import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import { Plus, Search, Trash2, Pencil, Loader2, Package } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { adminFetch } from "@/lib/admin-fetch";

export const Route = createFileRoute("/admin/products")({ component: ProductsAdmin });

type Product = {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: string;
  image_url: string | null;
  description: string | null;
  specs: Record<string, unknown>;
  created_at: string;
};

type Brand = { id: string; name: string; slug: string };

const CATEGORIES = ["phones", "tvs", "laptops", "audio", "appliances"] as const;

type FormState = {
  id?: string;
  slug: string;
  name: string;
  brand: string;
  category: typeof CATEGORIES[number];
  image_url: string;
  description: string;
  specsJson: string;
};

const blank: FormState = { slug: "", name: "", brand: "", category: "phones", image_url: "", description: "", specsJson: "{}" };
const ADD_BRAND_SENTINEL = "__add_brand__";

function ProductsAdmin() {
  const [rows, setRows] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(blank);
  const [busy, setBusy] = useState(false);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [addBrandOpen, setAddBrandOpen] = useState(false);
  const [newBrand, setNewBrand] = useState("");
  const [addingBrand, setAddingBrand] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ resource: "products", limit: "200" });
      if (q) params.set("q", q);
      const r = await adminFetch<{ rows: Product[]; total: number }>(`/api/admin/resources?${params}`);
      setRows(r.rows);
      setTotal(r.total);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [q]);

  const loadBrands = useCallback(async () => {
    try {
      const r = await adminFetch<{ rows: Brand[] }>(`/api/admin/resources?resource=brands&limit=500`);
      setBrands(r.rows);
    } catch (e) {
      // non-fatal
      console.warn("brands load failed", e);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void loadBrands(); }, [loadBrands]);

  const openNew = () => { setForm(blank); setOpen(true); };
  const openEdit = (p: Product) => {
    setForm({
      id: p.id, slug: p.slug, name: p.name, brand: p.brand,
      category: (CATEGORIES as readonly string[]).includes(p.category) ? p.category as FormState["category"] : "phones",
      image_url: p.image_url ?? "", description: p.description ?? "",
      specsJson: JSON.stringify(p.specs ?? {}, null, 2),
    });
    setOpen(true);
  };

  const onBrandChange = (v: string) => {
    if (v === ADD_BRAND_SENTINEL) {
      setNewBrand("");
      setAddBrandOpen(true);
      return;
    }
    setForm({ ...form, brand: v });
  };

  const submitNewBrand = async () => {
    const name = newBrand.trim();
    if (!name) return;
    setAddingBrand(true);
    try {
      const r = await adminFetch<{ row: Brand }>("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "brands", action: "create", payload: { name } }),
      });
      setBrands((prev) => [...prev, r.row].sort((a, b) => a.name.localeCompare(b.name)));
      setForm((f) => ({ ...f, brand: r.row.name }));
      setAddBrandOpen(false);
      toast.success("Brand added");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAddingBrand(false);
    }
  };

  const save = async () => {
    setBusy(true);
    try {
      let specs: Record<string, unknown> = {};
      try { specs = form.specsJson.trim() ? JSON.parse(form.specsJson) : {}; }
      catch { throw new Error("Specs must be valid JSON"); }
      if (!form.brand.trim()) throw new Error("Brand is required");
      const payload = {
        ...(form.id ? { id: form.id } : {}),
        slug: form.slug.trim(),
        name: form.name.trim(),
        brand: form.brand.trim(),
        category: form.category,
        image_url: form.image_url.trim() || null,
        description: form.description.trim() || null,
        specs,
      };
      await adminFetch("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "products", action: form.id ? "update" : "create", payload }),
      });
      toast.success(form.id ? "Product updated" : "Product created");
      setOpen(false);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this product? This will also remove its prices and history.")) return;
    try {
      await adminFetch("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "products", action: "delete", payload: { id } }),
      });
      toast.success("Deleted");
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  // Brand options include the currently-selected brand even if it isn't in the brands table yet.
  const brandOptions = (() => {
    const names = new Set(brands.map((b) => b.name));
    if (form.brand && !names.has(form.brand)) names.add(form.brand);
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  })();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <Package className="h-5 w-5 text-primary" /> Products
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{total.toLocaleString()} total</p>
        </div>
        <Button onClick={openNew}><Plus className="mr-1.5 h-4 w-4" /> New product</Button>
      </div>

      <Card className="p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by name, brand, or slug…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="pl-8"
          />
        </div>
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[80px]">Image</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Brand</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Slug</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                  <Loader2 className="mr-2 inline h-4 w-4 animate-spin" /> Loading…
                </TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">No products</TableCell></TableRow>
              ) : rows.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    {p.image_url ? (
                      <img src={p.image_url} alt="" className="h-10 w-10 rounded object-cover" />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded bg-muted text-muted-foreground"><Package className="h-4 w-4" /></div>
                    )}
                  </TableCell>
                  <TableCell className="font-medium">{p.name}</TableCell>
                  <TableCell className="text-muted-foreground">{p.brand}</TableCell>
                  <TableCell><Badge variant="outline" className="capitalize">{p.category}</Badge></TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{p.slug}</TableCell>
                  <TableCell className="text-right">
                    <Button size="icon" variant="ghost" onClick={() => openEdit(p)}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" className="text-destructive" onClick={() => remove(p.id)}><Trash2 className="h-4 w-4" /></Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit product" : "New product"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Brand">
              <Select value={form.brand || undefined} onValueChange={onBrandChange}>
                <SelectTrigger><SelectValue placeholder="Select a brand…" /></SelectTrigger>
                <SelectContent>
                  {brandOptions.map((name) => (
                    <SelectItem key={name} value={name}>{name}</SelectItem>
                  ))}
                  <SelectItem value={ADD_BRAND_SENTINEL} className="text-primary">
                    + Add new brand…
                  </SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Slug"><Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="iphone-15-pro" /></Field>
            <Field label="Category">
              <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v as FormState["category"] })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((c) => <SelectItem key={c} value={c} className="capitalize">{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Image URL" className="sm:col-span-2"><Input value={form.image_url} onChange={(e) => setForm({ ...form, image_url: e.target.value })} placeholder="https://…" /></Field>
            <Field label="Description" className="sm:col-span-2"><Textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
            <Field label="Specs (JSON)" className="sm:col-span-2">
              <Textarea rows={5} className="font-mono text-xs" value={form.specsJson} onChange={(e) => setForm({ ...form, specsJson: e.target.value })} />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button onClick={save} disabled={busy}>
              {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              {form.id ? "Save changes" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addBrandOpen} onOpenChange={setAddBrandOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Add a new brand</DialogTitle></DialogHeader>
          <Field label="Brand name">
            <Input
              autoFocus
              value={newBrand}
              onChange={(e) => setNewBrand(e.target.value)}
              placeholder="e.g. Samsung"
              onKeyDown={(e) => { if (e.key === "Enter") void submitNewBrand(); }}
            />
          </Field>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAddBrandOpen(false)} disabled={addingBrand}>Cancel</Button>
            <Button onClick={submitNewBrand} disabled={addingBrand || !newBrand.trim()}>
              {addingBrand && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Add brand
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <Label className="mb-1 block text-xs">{label}</Label>
      {children}
    </div>
  );
}
