import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import { Plus, Search, Trash2, Pencil, Loader2, Store, Tag, MapPin } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { adminFetch } from "@/lib/admin-fetch";
import { slugify } from "@/lib/utils";

export const Route = createFileRoute("/admin/vendors")({ component: VendorsAndBrandsAdmin });

type Vendor = {
  id: string; slug: string; name: string; location: string;
  region: string | null; district: string | null; landmark: string | null;
  phone: string | null; email: string | null; map_url: string | null;
  logo_url: string | null; trust_score: number; affiliate_tag: string | null;
};

type VendorFormState = {
  id?: string; slug: string; name: string; location: string;
  region: string; district: string; landmark: string;
  phone: string; email: string; map_url: string;
  logo_url: string; trust_score: number; affiliate_tag: string;
};
const blankVendor: VendorFormState = {
  slug: "", name: "", location: "", region: "", district: "", landmark: "",
  phone: "", email: "", map_url: "",
  logo_url: "", trust_score: 70, affiliate_tag: "",
};

type Brand = { id: string; name: string; slug: string };
type Lookup = { id: string; name: string; slug: string };
type BrandFormState = { id?: string; name: string; slug: string };
const blankBrand: BrandFormState = { name: "", slug: "" };

const ADD_REGION_SENTINEL = "__add_region__";
const ADD_DISTRICT_SENTINEL = "__add_district__";
const ADD_CITY_SENTINEL = "__add_city__";

function VendorsAndBrandsAdmin() {
  return (
    <div className="space-y-4">
      <Button asChild variant="outline"><Link to="/admin/vendor-claims">Review vendor claims and product requests</Link></Button>
      <Tabs defaultValue="vendors">
        <TabsList>
          <TabsTrigger value="vendors"><Store className="mr-1.5 h-4 w-4" /> Vendors</TabsTrigger>
          <TabsTrigger value="brands"><Tag className="mr-1.5 h-4 w-4" /> Brands</TabsTrigger>
        </TabsList>
        <TabsContent value="vendors" className="mt-4"><VendorsSection /></TabsContent>
        <TabsContent value="brands" className="mt-4"><BrandsSection /></TabsContent>
      </Tabs>
    </div>
  );
}

type QuickAddState = {
  open: boolean;
  resource: "regions" | "districts" | "cities" | null;
  label: string;
  value: string;
};

function VendorsSection() {
  const [rows, setRows] = useState<Vendor[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<VendorFormState>(blankVendor);
  const [busy, setBusy] = useState(false);
  const [regions, setRegions] = useState<Lookup[]>([]);
  const [districts, setDistricts] = useState<Lookup[]>([]);
  const [cities, setCities] = useState<Lookup[]>([]);
  const [quickAdd, setQuickAdd] = useState<QuickAddState>({ open: false, resource: null, label: "", value: "" });
  const [addingQuick, setAddingQuick] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ resource: "vendors", limit: "200" });
      if (q) params.set("q", q);
      const r = await adminFetch<{ rows: Vendor[]; total: number }>(`/api/admin/resources?${params}`);
      setRows(r.rows);
      setTotal(r.total);
    } catch (e) { toast.error((e as Error).message); }
    finally { setLoading(false); }
  }, [q]);

  const loadLookups = useCallback(async () => {
    try {
      const [r, d, c] = await Promise.all([
        adminFetch<{ rows: Lookup[] }>(`/api/admin/resources?resource=regions&limit=500`),
        adminFetch<{ rows: Lookup[] }>(`/api/admin/resources?resource=districts&limit=500`),
        adminFetch<{ rows: Lookup[] }>(`/api/admin/resources?resource=cities&limit=500`),
      ]);
      setRegions(r.rows); setDistricts(d.rows); setCities(c.rows);
    } catch (e) { console.warn("lookups load failed", e); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void loadLookups(); }, [loadLookups]);

  const openNew = () => { setForm(blankVendor); setOpen(true); };
  const openEdit = (v: Vendor) => {
    setForm({
      id: v.id, slug: v.slug, name: v.name, location: v.location,
      region: v.region ?? "", district: v.district ?? "", landmark: v.landmark ?? "",
      phone: v.phone ?? "", email: v.email ?? "", map_url: v.map_url ?? "",
      logo_url: v.logo_url ?? "", trust_score: v.trust_score, affiliate_tag: v.affiliate_tag ?? "",
    });
    setOpen(true);
  };

  const onSelectChange = (field: "region" | "district" | "location", value: string) => {
    if (value === ADD_REGION_SENTINEL) {
      setQuickAdd({ open: true, resource: "regions", label: "region", value: "" }); return;
    }
    if (value === ADD_DISTRICT_SENTINEL) {
      setQuickAdd({ open: true, resource: "districts", label: "district", value: "" }); return;
    }
    if (value === ADD_CITY_SENTINEL) {
      setQuickAdd({ open: true, resource: "cities", label: "city", value: "" }); return;
    }
    setForm((f) => ({ ...f, [field]: value }));
  };

  const submitQuickAdd = async () => {
    const name = quickAdd.value.trim();
    if (!name || !quickAdd.resource) return;
    setAddingQuick(true);
    try {
      const r = await adminFetch<{ row: Lookup }>("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: quickAdd.resource, action: "create", payload: { name } }),
      });
      const sorter = (a: Lookup, b: Lookup) => a.name.localeCompare(b.name);
      if (quickAdd.resource === "regions") {
        setRegions((p) => [...p, r.row].sort(sorter));
        setForm((f) => ({ ...f, region: r.row.name }));
      } else if (quickAdd.resource === "districts") {
        setDistricts((p) => [...p, r.row].sort(sorter));
        setForm((f) => ({ ...f, district: r.row.name }));
      } else {
        setCities((p) => [...p, r.row].sort(sorter));
        setForm((f) => ({ ...f, location: r.row.name }));
      }
      setQuickAdd({ open: false, resource: null, label: "", value: "" });
      toast.success(`${quickAdd.label.charAt(0).toUpperCase() + quickAdd.label.slice(1)} added`);
    } catch (e) { toast.error((e as Error).message); } finally { setAddingQuick(false); }
  };

  const save = async () => {
    setBusy(true);
    try {
      const payload = {
        ...(form.id ? { id: form.id } : {}),
        slug: form.slug.trim(), name: form.name.trim(), location: form.location.trim(),
        region: form.region.trim() || null,
        district: form.district.trim() || null,
        landmark: form.landmark.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        map_url: form.map_url.trim() || null,
        logo_url: form.logo_url.trim() || null,
        trust_score: Number(form.trust_score) || 70,
        affiliate_tag: form.affiliate_tag.trim() || null,
      };
      await adminFetch("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "vendors", action: form.id ? "update" : "create", payload }),
      });
      toast.success(form.id ? "Vendor updated" : "Vendor created");
      setOpen(false);
      await load();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this vendor? Their prices will be removed too.")) return;
    try {
      await adminFetch("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "vendors", action: "delete", payload: { id } }),
      });
      toast.success("Deleted");
      await load();
    } catch (e) { toast.error((e as Error).message); }
  };

  const mergedOptions = (list: Lookup[], current: string) => {
    const names = new Set(list.map((r) => r.name));
    if (current && !names.has(current)) names.add(current);
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  };

  const regionOptions = mergedOptions(regions, form.region);
  const districtOptions = mergedOptions(districts, form.district);
  const cityOptions = mergedOptions(cities, form.location);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight"><Store className="h-5 w-5 text-primary" /> Vendors</h1>
          <p className="mt-1 text-sm text-muted-foreground">{total.toLocaleString()} total</p>
        </div>
        <Button onClick={openNew}><Plus className="mr-1.5 h-4 w-4" /> New vendor</Button>
      </div>

      <Card className="p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search vendors…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-8" />
        </div>
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[60px]">Logo</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>City</TableHead>
                <TableHead>District</TableHead>
                <TableHead>Region</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Trust</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" /> Loading…</TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">No vendors</TableCell></TableRow>
              ) : rows.map((v) => (
                <TableRow key={v.id}>
                  <TableCell>
                    {v.logo_url ? <img src={v.logo_url} alt="" className="h-8 w-8 rounded object-contain" /> : <div className="h-8 w-8 rounded bg-muted" />}
                  </TableCell>
                  <TableCell className="font-medium">{v.name}</TableCell>
                  <TableCell className="text-muted-foreground">{v.location}</TableCell>
                  <TableCell className="text-muted-foreground">{v.district ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{v.region ?? "—"}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {v.phone || "—"}{v.email ? <><br />{v.email}</> : null}
                  </TableCell>
                  <TableCell className="tabular-nums">{v.trust_score}</TableCell>
                  <TableCell className="text-right">
                    <Button size="icon" variant="ghost" onClick={() => openEdit(v)}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" className="text-destructive" onClick={() => remove(v.id)}><Trash2 className="h-4 w-4" /></Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
          <DialogHeader><DialogTitle>{form.id ? "Edit vendor" : "New vendor"}</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name">
              <Input
                value={form.name}
                onChange={(e) => {
                  const name = e.target.value;
                  const next: VendorFormState = { ...form, name };
                  if (!form.id && !form.slug.trim()) next.slug = slugify(name);
                  setForm(next);
                }}
              />
            </Field>
            <Field label="Slug"><Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="auto from name" /></Field>
            <Field label="City / Location">
              <Select value={form.location || undefined} onValueChange={(v) => onSelectChange("location", v)}>
                <SelectTrigger><SelectValue placeholder="Select a city…" /></SelectTrigger>
                <SelectContent>
                  {cityOptions.map((name) => (
                    <SelectItem key={name} value={name}>{name}</SelectItem>
                  ))}
                  <SelectItem value={ADD_CITY_SENTINEL} className="text-primary">+ Add new city…</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="District">
              <Select value={form.district || undefined} onValueChange={(v) => onSelectChange("district", v)}>
                <SelectTrigger><SelectValue placeholder="Select a district…" /></SelectTrigger>
                <SelectContent>
                  {districtOptions.map((name) => (
                    <SelectItem key={name} value={name}>{name}</SelectItem>
                  ))}
                  <SelectItem value={ADD_DISTRICT_SENTINEL} className="text-primary">+ Add new district…</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Region">
              <Select value={form.region || undefined} onValueChange={(v) => onSelectChange("region", v)}>
                <SelectTrigger><SelectValue placeholder="Select a region…" /></SelectTrigger>
                <SelectContent>
                  {regionOptions.map((name) => (
                    <SelectItem key={name} value={name}>{name}</SelectItem>
                  ))}
                  <SelectItem value={ADD_REGION_SENTINEL} className="text-primary">+ Add new region…</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Closest landmark" className="sm:col-span-2">
              <Input value={form.landmark} onChange={(e) => setForm({ ...form, landmark: e.target.value })} placeholder="e.g. Opposite Accra Mall" />
            </Field>
            <Field label="Phone"><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+233 24 000 0000" /></Field>
            <Field label="Email"><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="hello@vendor.com" /></Field>
            <Field label="Google Maps URL / Address" className="sm:col-span-2">
              <Input value={form.map_url} onChange={(e) => setForm({ ...form, map_url: e.target.value })} placeholder="https://maps.google.com/?q=..." />
              <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3" /> Paste the share link from Google Maps.</p>
            </Field>
            <Field label="Trust score (0-100)"><Input type="number" min={0} max={100} value={form.trust_score} onChange={(e) => setForm({ ...form, trust_score: Number(e.target.value) })} /></Field>
            <Field label="Affiliate tag"><Input value={form.affiliate_tag} onChange={(e) => setForm({ ...form, affiliate_tag: e.target.value })} placeholder="?aff=mysite" /></Field>
            <Field label="Logo URL" className="sm:col-span-2"><Input value={form.logo_url} onChange={(e) => setForm({ ...form, logo_url: e.target.value })} /></Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button onClick={save} disabled={busy}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{form.id ? "Save changes" : "Create"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={quickAdd.open} onOpenChange={(o) => setQuickAdd((s) => ({ ...s, open: o }))}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Add a new {quickAdd.label}</DialogTitle></DialogHeader>
          <Field label={`${quickAdd.label.charAt(0).toUpperCase() + quickAdd.label.slice(1)} name`}>
            <Input
              autoFocus value={quickAdd.value}
              onChange={(e) => setQuickAdd((s) => ({ ...s, value: e.target.value }))}
              placeholder={quickAdd.resource === "regions" ? "e.g. Greater Accra" : quickAdd.resource === "districts" ? "e.g. Ayawaso West" : "e.g. Accra"}
              onKeyDown={(e) => { if (e.key === "Enter") void submitQuickAdd(); }}
            />
          </Field>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setQuickAdd({ open: false, resource: null, label: "", value: "" })} disabled={addingQuick}>Cancel</Button>
            <Button onClick={submitQuickAdd} disabled={addingQuick || !quickAdd.value.trim()}>
              {addingQuick && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Add {quickAdd.label}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function BrandsSection() {
  const [rows, setRows] = useState<Brand[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<BrandFormState>(blankBrand);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ resource: "brands", limit: "500" });
      if (q) params.set("q", q);
      const r = await adminFetch<{ rows: Brand[]; total: number }>(`/api/admin/resources?${params}`);
      setRows(r.rows);
      setTotal(r.total);
    } catch (e) { toast.error((e as Error).message); }
    finally { setLoading(false); }
  }, [q]);

  useEffect(() => { void load(); }, [load]);

  const openNew = () => { setForm(blankBrand); setOpen(true); };
  const openEdit = (b: Brand) => { setForm({ id: b.id, name: b.name, slug: b.slug }); setOpen(true); };

  const save = async () => {
    setBusy(true);
    try {
      const payload: Record<string, unknown> = { name: form.name.trim() };
      if (form.slug.trim()) payload.slug = form.slug.trim();
      if (form.id) payload.id = form.id;
      await adminFetch("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "brands", action: form.id ? "update" : "create", payload }),
      });
      toast.success(form.id ? "Brand updated" : "Brand created");
      setOpen(false);
      await load();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this brand? Existing products will keep their brand text.")) return;
    try {
      await adminFetch("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "brands", action: "delete", payload: { id } }),
      });
      toast.success("Deleted");
      await load();
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight"><Tag className="h-5 w-5 text-primary" /> Brands</h1>
          <p className="mt-1 text-sm text-muted-foreground">{total.toLocaleString()} total</p>
        </div>
        <Button onClick={openNew}><Plus className="mr-1.5 h-4 w-4" /> New brand</Button>
      </div>

      <Card className="p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search brands…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-8" />
        </div>
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Slug</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={3} className="py-8 text-center text-sm text-muted-foreground"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" /> Loading…</TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={3} className="py-8 text-center text-sm text-muted-foreground">No brands yet</TableCell></TableRow>
              ) : rows.map((b) => (
                <TableRow key={b.id}>
                  <TableCell className="font-medium">{b.name}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{b.slug}</TableCell>
                  <TableCell className="text-right">
                    <Button size="icon" variant="ghost" onClick={() => openEdit(b)}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" className="text-destructive" onClick={() => remove(b.id)}><Trash2 className="h-4 w-4" /></Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{form.id ? "Edit brand" : "New brand"}</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <Field label="Name"><Input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Samsung" /></Field>
            <Field label="Slug (optional)"><Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="auto from name" /></Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button onClick={save} disabled={busy || !form.name.trim()}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{form.id ? "Save changes" : "Create"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return <div className={className}><Label className="mb-1 block text-xs">{label}</Label>{children}</div>;
}
