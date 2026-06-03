import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useCallback, useMemo } from "react";
import { Plus, Search, Trash2, Pencil, Loader2, Tag } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { adminFetch } from "@/lib/admin-fetch";

export const Route = createFileRoute("/admin/categories")({ component: CategoriesAdmin });

type Category = {
  id: string;
  name: string;
  slug: string;
  sort_order: number;
  parent_id: string | null;
  created_at: string;
};
type FormState = { id?: string; name: string; slug: string; sort_order: number; parent_id: string | null };
const blank: FormState = { name: "", slug: "", sort_order: 0, parent_id: null };
const NO_PARENT = "__none__";

function CategoriesAdmin() {
  const [rows, setRows] = useState<Category[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(blank);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ resource: "categories", limit: "500" });
      if (q) params.set("q", q);
      const r = await adminFetch<{ rows: Category[]; total: number }>(`/api/admin/resources?${params}`);
      setRows(r.rows);
      setTotal(r.total);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => { void load(); }, [load]);

  const byId = useMemo(() => new Map(rows.map((c) => [c.id, c])), [rows]);

  // Build sorted hierarchical list: parents then their children, indented.
  const ordered = useMemo(() => {
    const parents = rows.filter((c) => !c.parent_id).sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
    const out: { row: Category; depth: number }[] = [];
    for (const p of parents) {
      out.push({ row: p, depth: 0 });
      const kids = rows.filter((c) => c.parent_id === p.id).sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
      for (const k of kids) out.push({ row: k, depth: 1 });
    }
    // Orphans (parent_id pointing to nothing) — show at end.
    for (const c of rows) {
      if (c.parent_id && !byId.has(c.parent_id)) out.push({ row: c, depth: 0 });
    }
    return out;
  }, [rows, byId]);

  const openNew = () => { setForm(blank); setOpen(true); };
  const openEdit = (c: Category) => {
    setForm({ id: c.id, name: c.name, slug: c.slug, sort_order: c.sort_order, parent_id: c.parent_id });
    setOpen(true);
  };

  // Valid parents: any top-level category, excluding the one being edited (no self).
  // Keep it simple: only allow 2 levels for now — no nesting under a child.
  const parentOptions = useMemo(() => {
    return rows.filter((c) => !c.parent_id && c.id !== form.id).sort((a, b) => a.name.localeCompare(b.name));
  }, [rows, form.id]);

  const save = async () => {
    if (!form.name.trim()) { toast.error("Name required"); return; }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        sort_order: form.sort_order,
        parent_id: form.parent_id,
      };
      if (form.slug.trim()) payload.slug = form.slug.trim();
      if (form.id) payload.id = form.id;
      await adminFetch("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "categories", action: form.id ? "update" : "create", payload }),
      });
      toast.success(form.id ? "Category updated" : "Category created");
      setOpen(false);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    const hasKids = rows.some((c) => c.parent_id === id);
    const msg = hasKids
      ? "Delete this category? Its subcategories will become top-level. Products using it will keep the label as text."
      : "Delete this category? Products using it will keep the label as text.";
    if (!confirm(msg)) return;
    try {
      await adminFetch("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "categories", action: "delete", payload: { id } }),
      });
      toast.success("Deleted");
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <Tag className="h-5 w-5 text-primary" /> Categories
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{total.toLocaleString()} total · supports one level of subcategories</p>
        </div>
        <Button onClick={openNew}><Plus className="mr-1.5 h-4 w-4" /> New category</Button>
      </div>

      <Card className="p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search categories…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-8" />
        </div>
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Parent</TableHead>
                <TableHead>Slug</TableHead>
                <TableHead className="w-[100px]">Sort</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                  <Loader2 className="mr-2 inline h-4 w-4 animate-spin" /> Loading…
                </TableCell></TableRow>
              ) : ordered.length === 0 ? (
                <TableRow><TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">No categories</TableCell></TableRow>
              ) : ordered.map(({ row: c, depth }) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">
                    <span style={{ paddingLeft: `${depth * 20}px` }} className="inline-flex items-center gap-1.5">
                      {depth > 0 && <span className="text-muted-foreground">└</span>}
                      {c.name}
                    </span>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {c.parent_id ? byId.get(c.parent_id)?.name ?? <span className="italic">unknown</span> : <span className="text-xs">—</span>}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{c.slug}</TableCell>
                  <TableCell>{c.sort_order}</TableCell>
                  <TableCell className="text-right">
                    <Button size="icon" variant="ghost" onClick={() => openEdit(c)}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" className="text-destructive" onClick={() => remove(c.id)}><Trash2 className="h-4 w-4" /></Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{form.id ? "Edit category" : "New category"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="mb-1 block text-xs">Name</Label>
              <Input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Cameras" />
            </div>
            <div>
              <Label className="mb-1 block text-xs">Parent category (optional)</Label>
              <Select
                value={form.parent_id ?? NO_PARENT}
                onValueChange={(v) => setForm({ ...form, parent_id: v === NO_PARENT ? null : v })}
              >
                <SelectTrigger><SelectValue placeholder="Top-level category" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_PARENT}>— None (top-level) —</SelectItem>
                  {parentOptions.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-xs text-muted-foreground">Choose a parent to make this a subcategory.</p>
            </div>
            <div>
              <Label className="mb-1 block text-xs">Slug (optional)</Label>
              <Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="auto from name" />
            </div>
            <div>
              <Label className="mb-1 block text-xs">Sort order</Label>
              <Input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) || 0 })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button onClick={save} disabled={busy}>
              {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              {form.id ? "Save" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
