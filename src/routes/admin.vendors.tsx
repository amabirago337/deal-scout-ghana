import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import { Plus, Search, Trash2, Pencil, Loader2, Store, Tag } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { adminFetch } from "@/lib/admin-fetch";

export const Route = createFileRoute("/admin/vendors")({ component: VendorsAndBrandsAdmin });

type Vendor = {
  id: string; slug: string; name: string; location: string;
  logo_url: string | null; trust_score: number; affiliate_tag: string | null;
};

type VendorFormState = {
  id?: string; slug: string; name: string; location: string;
  logo_url: string; trust_score: number; affiliate_tag: string;
};
const blankVendor: VendorFormState = { slug: "", name: "", location: "", logo_url: "", trust_score: 70, affiliate_tag: "" };

type Brand = { id: string; name: string; slug: string };
type BrandFormState = { id?: string; name: string; slug: string };
const blankBrand: BrandFormState = { name: "", slug: "" };

function VendorsAndBrandsAdmin() {
  return (
    <div className="space-y-4">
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

function VendorsSection() {
  const [rows, setRows] = useState<Vendor[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<VendorFormState>(blankVendor);
  const [busy, setBusy] = useState(false);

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

  useEffect(() => { void load(); }, [load]);

  const openNew = () => { setForm(blankVendor); setOpen(true); };
  const openEdit = (v: Vendor) => {
    setForm({
      id: v.id, slug: v.slug, name: v.name, location: v.location,
      logo_url: v.logo_url ?? "", trust_score: v.trust_score, affiliate_tag: v.affiliate_tag ?? "",
    });
    setOpen(true);
  };

  const save = async () => {
    setBusy(true);
    try {
      const payload = {
        ...(form.id ? { id: form.id } : {}),
        slug: form.slug.trim(), name: form.name.trim(), location: form.location.trim(),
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
                <TableHead>Location</TableHead>
                <TableHead>Trust</TableHead>
                <TableHead>Affiliate tag</TableHead>
                <TableHead>Slug</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" /> Loading…</TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">No vendors</TableCell></TableRow>
              ) : rows.map((v) => (
                <TableRow key={v.id}>
                  <TableCell>
                    {v.logo_url ? <img src={v.logo_url} alt="" className="h-8 w-8 rounded object-contain" /> : <div className="h-8 w-8 rounded bg-muted" />}
                  </TableCell>
                  <TableCell className="font-medium">{v.name}</TableCell>
                  <TableCell className="text-muted-foreground">{v.location}</TableCell>
                  <TableCell className="tabular-nums">{v.trust_score}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{v.affiliate_tag ?? "—"}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{v.slug}</TableCell>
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
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>{form.id ? "Edit vendor" : "New vendor"}</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Slug"><Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="jumia-gh" /></Field>
            <Field label="Location"><Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Accra" /></Field>
            <Field label="Trust score (0-100)"><Input type="number" min={0} max={100} value={form.trust_score} onChange={(e) => setForm({ ...form, trust_score: Number(e.target.value) })} /></Field>
            <Field label="Logo URL" className="sm:col-span-2"><Input value={form.logo_url} onChange={(e) => setForm({ ...form, logo_url: e.target.value })} /></Field>
            <Field label="Affiliate tag" className="sm:col-span-2"><Input value={form.affiliate_tag} onChange={(e) => setForm({ ...form, affiliate_tag: e.target.value })} placeholder="?aff=mysite" /></Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button onClick={save} disabled={busy}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{form.id ? "Save changes" : "Create"}</Button>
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
