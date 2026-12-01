import { normalizeAxes } from "@/lib/variants";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import { Plus, Search, Trash2, Pencil, Loader2, Package, X } from "lucide-react";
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
import { slugify } from "@/lib/utils";

export const Route = createFileRoute("/admin/products")({ component: ProductsAdmin });

type Product = {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: string;
  categories: string[] | null;
  image_url: string | null;
  description: string | null;
  specs: Record<string, unknown>;
  attribute_axes?: Axis[] | null;
  created_at: string;
};

type Brand = { id: string; name: string; slug: string };
type Category = { id: string; name: string; slug: string; sort_order: number; parent_id: string | null };
type SpecRow = { key: string; value: string };
type Axis = { slug: string; name: string; values: string[] };
type AxisDraft = { slug: string; name: string; valuesText: string };
type AxisDef = { id: string; slug: string; name: string; default_values: string[] };
type Variant = {
  id: string;
  product_id: string;
  sku: string;
  attributes: Record<string, string>;
  image_url: string | null;
  is_default: boolean;
};

type FormState = {
  id?: string;
  slug: string;
  name: string;
  brand: string;
  categories: string[];
  image_url: string;
  description: string;
  specs: SpecRow[];
  axes: AxisDraft[];
};

const blank: FormState = { slug: "", name: "", brand: "", categories: [], image_url: "", description: "", specs: [], axes: [] };
const ADD_BRAND_SENTINEL = "__add_brand__";
const ADD_CATEGORY_SENTINEL = "__add_category__";
const ADD_AXIS_SENTINEL = "__add_axis__";

function specsObjectToRows(obj: Record<string, unknown>): SpecRow[] {
  return Object.entries(obj ?? {}).map(([key, value]) => ({
    key,
    value: typeof value === "string" ? value : JSON.stringify(value),
  }));
}

function rowsToSpecsObject(rows: SpecRow[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const r of rows) {
    const k = r.key.trim();
    if (!k) continue;
    out[k] = r.value;
  }
  return out;
}

function axesToDrafts(axes: unknown): AxisDraft[] {
  return normalizeAxes(axes).map((a) => ({ slug: a.slug, name: a.name, valuesText: a.values.join(", ") }));
}
function draftsToAxes(drafts: AxisDraft[]): Axis[] {
  return drafts
    .map((d) => ({
      slug: d.slug.trim().toLowerCase(),
      name: d.name.trim(),
      values: d.valuesText.split(",").map((v) => v.trim()).filter(Boolean),
    }))
    .filter((a) => a.slug && a.name && a.values.length > 0);
}

function ProductsAdmin() {
  const [rows, setRows] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(blank);
  const [busy, setBusy] = useState(false);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [addBrandOpen, setAddBrandOpen] = useState(false);
  const [newBrand, setNewBrand] = useState("");
  const [addingBrand, setAddingBrand] = useState(false);
  const [addCategoryOpen, setAddCategoryOpen] = useState(false);
  const [newCategory, setNewCategory] = useState("");
  const [addingCategory, setAddingCategory] = useState(false);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [variantsBusy, setVariantsBusy] = useState(false);
  const [axisLibrary, setAxisLibrary] = useState<AxisDef[]>([]);
  const [addAxisOpen, setAddAxisOpen] = useState(false);
  const [newAxisName, setNewAxisName] = useState("");
  const [newAxisValues, setNewAxisValues] = useState("");
  const [addingAxis, setAddingAxis] = useState(false);
  const [pendingAxisRow, setPendingAxisRow] = useState<number | null>(null);

  const loadVariants = useCallback(async (productId: string) => {
    setVariants([]);
    try {
      const r = await adminFetch<{ rows: Variant[] }>(
        `/api/admin/resources?resource=variants&product_id=${productId}&limit=500`
      );
      setVariants(r.rows ?? []);
    } catch (e) { console.warn("variants load failed", e); }
  }, []);

  const regenerateVariants = async () => {
    if (!form.id) return;
    setVariantsBusy(true);
    try {
      const r = await adminFetch<{ created: number; skipped: number }>("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "variants", action: "regenerate", payload: { product_id: form.id } }),
      });
      toast.success(`Generated ${r.created} variant${r.created === 1 ? "" : "s"} (${r.skipped} already existed)`);
      await loadVariants(form.id);
    } catch (e) { toast.error((e as Error).message); } finally { setVariantsBusy(false); }
  };

  const deleteVariant = async (id: string) => {
    if (!confirm("Delete this variant?")) return;
    try {
      await adminFetch("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "variants", action: "delete", payload: { id } }),
      });
      if (form.id) await loadVariants(form.id);
    } catch (e) { toast.error((e as Error).message); }
  };

  const setVariantDefault = async (id: string) => {
    if (!form.id) return;
    try {
      // Clear current defaults then set this one.
      for (const v of variants.filter((x) => x.is_default && x.id !== id)) {
        await adminFetch("/api/admin/resources", {
          method: "POST",
          body: JSON.stringify({ resource: "variants", action: "update", payload: { id: v.id, product_id: form.id, is_default: false } }),
        });
      }
      await adminFetch("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "variants", action: "update", payload: { id, product_id: form.id, is_default: true } }),
      });
      await loadVariants(form.id);
    } catch (e) { toast.error((e as Error).message); }
  };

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
    } catch (e) { console.warn("brands load failed", e); }
  }, []);

  const loadCategories = useCallback(async () => {
    try {
      const r = await adminFetch<{ rows: Category[] }>(`/api/admin/resources?resource=categories&limit=500`);
      setCategories(r.rows);
    } catch (e) { console.warn("categories load failed", e); }
  }, []);

  const loadAxisLibrary = useCallback(async () => {
    try {
      const r = await adminFetch<{ rows: AxisDef[] }>(`/api/admin/resources?resource=attribute_axes&limit=500`);
      setAxisLibrary(r.rows ?? []);
    } catch (e) { console.warn("axis library load failed", e); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void loadBrands(); void loadCategories(); void loadAxisLibrary(); }, [loadBrands, loadCategories, loadAxisLibrary]);

  const openNew = () => { setForm(blank); setOpen(true); };
  const openEdit = (p: Product) => {
    const cats = (p.categories && p.categories.length > 0)
      ? p.categories
      : (p.category ? [p.category] : []);
    setForm({
      id: p.id, slug: p.slug, name: p.name, brand: p.brand,
      categories: cats,
      image_url: p.image_url ?? "", description: p.description ?? "",
      specs: specsObjectToRows(p.specs ?? {}),
      axes: axesToDrafts(p.attribute_axes ?? null),
    });
    void loadVariants(p.id);
    setOpen(true);
  };

  const onBrandChange = (v: string) => {
    if (v === ADD_BRAND_SENTINEL) { setNewBrand(""); setAddBrandOpen(true); return; }
    setForm({ ...form, brand: v });
  };

  const onAddCategorySelect = (v: string) => {
    if (v === ADD_CATEGORY_SENTINEL) { setNewCategory(""); setAddCategoryOpen(true); return; }
    if (!v) return;
    setForm((f) => f.categories.includes(v) ? f : { ...f, categories: [...f.categories, v] });
  };

  const removeCategory = (slug: string) => {
    setForm((f) => ({ ...f, categories: f.categories.filter((c) => c !== slug) }));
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
    } catch (e) { toast.error((e as Error).message); } finally { setAddingBrand(false); }
  };

  const submitNewCategory = async () => {
    const name = newCategory.trim();
    if (!name) return;
    setAddingCategory(true);
    try {
      const r = await adminFetch<{ row: Category }>("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "categories", action: "create", payload: { name } }),
      });
      setCategories((prev) => [...prev, r.row].sort((a, b) => (a.sort_order - b.sort_order) || a.name.localeCompare(b.name)));
      setForm((f) => f.categories.includes(r.row.slug) ? f : { ...f, categories: [...f.categories, r.row.slug] });
      setAddCategoryOpen(false);
      toast.success("Category added");
    } catch (e) { toast.error((e as Error).message); } finally { setAddingCategory(false); }
  };

  const onAxisSelect = (rowIdx: number, slug: string) => {
    if (slug === ADD_AXIS_SENTINEL) {
      setPendingAxisRow(rowIdx);
      setNewAxisName("");
      setNewAxisValues("");
      setAddAxisOpen(true);
      return;
    }
    const def = axisLibrary.find((a) => a.slug === slug);
    if (!def) return;
    setForm((f) => ({
      ...f,
      axes: f.axes.map((a, idx) => idx === rowIdx ? {
        slug: def.slug,
        name: def.name,
        // Pre-fill with the axis's default values only if the row is still empty.
        valuesText: a.valuesText.trim() ? a.valuesText : def.default_values.join(", "),
      } : a),
    }));
  };

  const submitNewAxis = async () => {
    const name = newAxisName.trim();
    if (!name) return;
    setAddingAxis(true);
    try {
      const defaults = newAxisValues.split(",").map((v) => v.trim()).filter(Boolean);
      const r = await adminFetch<{ row: AxisDef }>("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "attribute_axes", action: "create", payload: { name, default_values: defaults } }),
      });
      setAxisLibrary((prev) => [...prev, r.row].sort((a, b) => a.name.localeCompare(b.name)));
      const targetIdx = pendingAxisRow;
      setForm((f) => {
        const axes = [...f.axes];
        const draft: AxisDraft = { slug: r.row.slug, name: r.row.name, valuesText: r.row.default_values.join(", ") };
        if (targetIdx == null || targetIdx >= axes.length) axes.push(draft);
        else axes[targetIdx] = { ...axes[targetIdx], ...draft, valuesText: axes[targetIdx].valuesText.trim() ? axes[targetIdx].valuesText : draft.valuesText };
        return { ...f, axes };
      });
      setAddAxisOpen(false);
      setPendingAxisRow(null);
      toast.success("Axis added to library");
    } catch (e) { toast.error((e as Error).message); } finally { setAddingAxis(false); }
  };


  const save = async () => {
    setBusy(true);
    try {
      if (!form.brand.trim()) throw new Error("Brand is required");
      if (form.categories.length === 0) throw new Error("At least one category is required");
      const specs = rowsToSpecsObject(form.specs);
      const cats = form.categories.map((c) => c.trim()).filter(Boolean);
      const axes = draftsToAxes(form.axes);
      const payload = {
        ...(form.id ? { id: form.id } : {}),
        slug: form.slug.trim(),
        name: form.name.trim(),
        brand: form.brand.trim(),
        category: cats[0],
        categories: cats,
        image_url: form.image_url.trim() || null,
        description: form.description.trim() || null,
        specs,
        attribute_axes: axes,
      };
      const r = await adminFetch<{ row: { id: string } }>("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "products", action: form.id ? "update" : "create", payload }),
      });
      // If axes were defined, auto-regenerate variants so the admin doesn't have to click twice.
      const productId = form.id ?? r?.row?.id;
      if (productId && axes.length > 0) {
        await adminFetch("/api/admin/resources", {
          method: "POST",
          body: JSON.stringify({ resource: "variants", action: "regenerate", payload: { product_id: productId } }),
        });
      }
      toast.success(form.id ? "Product updated" : "Product created");
      setOpen(false);
      await load();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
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
    } catch (e) { toast.error((e as Error).message); }
  };

  const brandOptions = (() => {
    const names = new Set(brands.map((b) => b.name));
    if (form.brand && !names.has(form.brand)) names.add(form.brand);
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  })();

  const categoryNameBySlug = (slug: string) =>
    categories.find((c) => c.slug === slug)?.name ?? slug;
  // Recursive depth-first walk so nested subcategories at any depth are selectable.
  const availableCategoryOptions = (() => {
    const out: { c: Category; depth: number }[] = [];
    const sortFn = (a: Category, b: Category) =>
      a.sort_order - b.sort_order || a.name.localeCompare(b.name);
    const walk = (parentId: string | null, depth: number) => {
      categories
        .filter((c) => (c.parent_id ?? null) === parentId)
        .sort(sortFn)
        .forEach((c) => {
          if (!form.categories.includes(c.slug)) out.push({ c, depth });
          walk(c.id, depth + 1);
        });
    };
    walk(null, 0);
    // Orphans (parent_id refers to a missing row)
    const known = new Set(categories.map((c) => c.id));
    categories
      .filter((c) => c.parent_id && !known.has(c.parent_id) && !form.categories.includes(c.slug))
      .forEach((c) => out.push({ c, depth: 0 }));
    return out;
  })();

  const updateSpec = (i: number, patch: Partial<SpecRow>) => {
    setForm((f) => ({ ...f, specs: f.specs.map((r, idx) => idx === i ? { ...r, ...patch } : r) }));
  };
  const addSpec = () => setForm((f) => ({ ...f, specs: [...f.specs, { key: "", value: "" }] }));
  const removeSpec = (i: number) => setForm((f) => ({ ...f, specs: f.specs.filter((_, idx) => idx !== i) }));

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
          <Input placeholder="Search by name, brand, or slug…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-8" />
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
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit product" : "New product"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name">
              <Input
                value={form.name}
                onChange={(e) => {
                  const name = e.target.value;
                  const next: FormState = { ...form, name };
                  if (!form.id && !form.slug.trim()) next.slug = slugify(name);
                  setForm(next);
                }}
              />
            </Field>
            <Field label="Brand">
              <Select value={form.brand || undefined} onValueChange={onBrandChange}>
                <SelectTrigger><SelectValue placeholder="Select a brand…" /></SelectTrigger>
                <SelectContent>
                  {brandOptions.map((name) => (
                    <SelectItem key={name} value={name}>{name}</SelectItem>
                  ))}
                  <SelectItem value={ADD_BRAND_SENTINEL} className="text-primary">+ Add new brand…</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Slug"><Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="auto from name" /></Field>
            <Field label="Categories" className="sm:col-span-2">
              <div className="space-y-2">
                {form.categories.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {form.categories.map((slug) => (
                      <span key={slug} className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 text-xs">
                        <span className="capitalize">{categoryNameBySlug(slug)}</span>
                        <button type="button" onClick={() => removeCategory(slug)} className="text-muted-foreground hover:text-destructive">
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">No categories selected yet.</p>
                )}
                <Select value="" onValueChange={onAddCategorySelect}>
                  <SelectTrigger><SelectValue placeholder="Add a category…" /></SelectTrigger>
                  <SelectContent>
                    {availableCategoryOptions.map(({ c, depth }) => (
                      <SelectItem key={c.slug} value={c.slug} className="capitalize">
                        {depth > 0 ? `↳ ${c.name}` : c.name}
                      </SelectItem>
                    ))}
                    <SelectItem value={ADD_CATEGORY_SENTINEL} className="text-primary">+ Add new category…</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </Field>
            <Field label="Image URL" className="sm:col-span-2"><Input value={form.image_url} onChange={(e) => setForm({ ...form, image_url: e.target.value })} placeholder="https://…" /></Field>
            <Field label="Description" className="sm:col-span-2"><Textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
            <div className="sm:col-span-2">
              <div className="mb-2 flex items-center justify-between">
                <Label className="text-xs">Specs</Label>
                <Button type="button" size="sm" variant="outline" onClick={addSpec}>
                  <Plus className="mr-1 h-3.5 w-3.5" /> Add spec
                </Button>
              </div>
              {form.specs.length === 0 ? (
                <p className="rounded-md border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                  No specs yet. Add fields like “Display”, “RAM”, “Battery”…
                </p>
              ) : (
                <div className="space-y-2">
                  {form.specs.map((row, i) => (
                    <div key={i} className="grid grid-cols-[1fr_1.5fr_auto] items-center gap-2">
                      <Input placeholder="Field (e.g. RAM)" value={row.key} onChange={(e) => updateSpec(i, { key: e.target.value })} />
                      <Input placeholder="Value (e.g. 8 GB)" value={row.value} onChange={(e) => updateSpec(i, { value: e.target.value })} />
                      <Button type="button" size="icon" variant="ghost" className="text-destructive" onClick={() => removeSpec(i)}>
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Variant axes — defines axes like Storage / Condition / Color */}
            <div className="sm:col-span-2">
              <div className="mb-2 flex items-center justify-between">
                <div>
                  <Label className="text-xs">Variant axes</Label>
                  <p className="text-[11px] text-muted-foreground">
                    Pick an axis from your library (e.g. Condition, Storage). Each axis can hold multiple values for this product. On save, one variant is generated per combination.
                  </p>
                </div>
                <Button type="button" size="sm" variant="outline"
                  onClick={() => setForm((f) => ({ ...f, axes: [...f.axes, { slug: "", name: "", valuesText: "" }] }))}>
                  <Plus className="mr-1 h-3.5 w-3.5" /> Add axis
                </Button>
              </div>
              {form.axes.length === 0 ? (
                <p className="rounded-md border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                  No variants. Add an axis like &quot;Condition&quot; with values &quot;New, Used&quot; or &quot;Storage&quot; with &quot;128GB, 256GB&quot;.
                </p>
              ) : (
                <div className="space-y-2">
                  {form.axes.map((axis, i) => {
                    const usedSlugs = new Set(form.axes.map((a, idx) => idx === i ? null : a.slug).filter(Boolean) as string[]);
                    return (
                    <div key={i} className="grid grid-cols-[1fr_2fr_auto] items-center gap-2">
                      <Select
                        value={axis.slug || undefined}
                        onValueChange={(v) => onAxisSelect(i, v)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Pick axis…" />
                        </SelectTrigger>
                        <SelectContent>
                          {axisLibrary
                            .filter((def) => def.slug === axis.slug || !usedSlugs.has(def.slug))
                            .map((def) => (
                              <SelectItem key={def.slug} value={def.slug}>{def.name}</SelectItem>
                            ))}
                          <SelectItem value={ADD_AXIS_SENTINEL}>+ New axis…</SelectItem>
                        </SelectContent>
                      </Select>
                      <Input
                        placeholder="Values for this product, comma-separated (e.g. New, Used)"
                        value={axis.valuesText}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            axes: f.axes.map((a, idx) => (idx === i ? { ...a, valuesText: e.target.value } : a)),
                          }))
                        }
                      />
                      <Button
                        type="button" size="icon" variant="ghost" className="text-destructive"
                        onClick={() => setForm((f) => ({ ...f, axes: f.axes.filter((_, idx) => idx !== i) }))}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Existing variants (edit-mode only) */}
            {form.id ? (
              <div className="sm:col-span-2">
                <div className="mb-2 flex items-center justify-between">
                  <Label className="text-xs">Generated variants</Label>
                  <Button type="button" size="sm" variant="outline" disabled={variantsBusy} onClick={regenerateVariants}>
                    {variantsBusy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Plus className="mr-1 h-3.5 w-3.5" />}
                    Regenerate from axes
                  </Button>
                </div>
                {variants.length === 0 ? (
                  <p className="rounded-md border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground">
                    No variants yet. Add axes above and save, or click Regenerate.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {variants.map((v) => (
                      <div key={v.id} className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface px-2.5 py-1.5">
                        <div className="min-w-0 flex-1 text-xs">
                          <div className="font-medium">
                            {Object.entries(v.attributes ?? {}).map(([, val]) => val).join(" · ") || "(default)"}
                          </div>
                          <div className="font-mono text-[10px] text-muted-foreground truncate">{v.sku}</div>
                        </div>
                        {v.is_default ? (
                          <Badge variant="outline" className="text-primary">Default</Badge>
                        ) : (
                          <Button type="button" size="sm" variant="ghost" onClick={() => setVariantDefault(v.id)}>
                            Set default
                          </Button>
                        )}
                        <Button type="button" size="icon" variant="ghost" className="text-destructive" onClick={() => deleteVariant(v.id)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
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
              autoFocus value={newBrand} onChange={(e) => setNewBrand(e.target.value)}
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

      <Dialog open={addCategoryOpen} onOpenChange={setAddCategoryOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Add a new category</DialogTitle></DialogHeader>
          <Field label="Category name">
            <Input
              autoFocus value={newCategory} onChange={(e) => setNewCategory(e.target.value)}
              placeholder="e.g. Cameras"
              onKeyDown={(e) => { if (e.key === "Enter") void submitNewCategory(); }}
            />
          </Field>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAddCategoryOpen(false)} disabled={addingCategory}>Cancel</Button>
            <Button onClick={submitNewCategory} disabled={addingCategory || !newCategory.trim()}>
              {addingCategory && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Add category
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addAxisOpen} onOpenChange={(o) => { setAddAxisOpen(o); if (!o) setPendingAxisRow(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Add a new axis</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground">
            Axes are reusable across products. Example: <strong>Condition</strong> with values <em>New, Used</em>.
          </p>
          <Field label="Axis name">
            <Input
              autoFocus value={newAxisName} onChange={(e) => setNewAxisName(e.target.value)}
              placeholder="e.g. Condition"
            />
          </Field>
          <Field label="Default values (optional, comma-separated)">
            <Input
              value={newAxisValues} onChange={(e) => setNewAxisValues(e.target.value)}
              placeholder="e.g. New, Used, Refurbished"
              onKeyDown={(e) => { if (e.key === "Enter") void submitNewAxis(); }}
            />
          </Field>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAddAxisOpen(false)} disabled={addingAxis}>Cancel</Button>
            <Button onClick={submitNewAxis} disabled={addingAxis || !newAxisName.trim()}>
              {addingAxis && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Add axis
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
