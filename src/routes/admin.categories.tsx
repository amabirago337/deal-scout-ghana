import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useCallback, useMemo } from "react";
import { Plus, Search, Trash2, Pencil, Loader2, Tag, ChevronRight, ChevronDown } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { adminFetch } from "@/lib/admin-fetch";
import { supabase } from "@/integrations/supabase/client";
import { descendantIds, ancestorIds, flattenTree, type CategoryNode } from "@/lib/categories";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/categories")({ component: CategoriesAdmin });

type Category = CategoryNode & { created_at?: string };
type FormState = { id?: string; name: string; slug: string; sort_order: number; parent_id: string | null };
const blank: FormState = { name: "", slug: "", sort_order: 0, parent_id: null };
const NO_PARENT = "__none__";

function CategoriesAdmin() {
  const [rows, setRows] = useState<Category[]>([]);
  const [productCounts, setProductCounts] = useState<Record<string, number>>({});
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(blank);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [r, prodRes] = await Promise.all([
        adminFetch<{ rows: Category[]; total: number }>(`/api/admin/resources?resource=categories&limit=1000`),
        supabase.from("products").select("category, categories"),
      ]);
      setRows(r.rows);
      setTotal(r.total);
      const counts: Record<string, number> = {};
      (prodRes.data ?? []).forEach((p) => {
        const slugs = new Set<string>();
        if (p.category) slugs.add(p.category);
        (p.categories ?? []).forEach((s: string) => slugs.add(s));
        slugs.forEach((s) => { counts[s] = (counts[s] || 0) + 1; });
      });
      setProductCounts(counts);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const byId = useMemo(() => new Map(rows.map((c) => [c.id, c])), [rows]);
  const childrenById = useMemo(() => {
    const m = new Map<string | null, Category[]>();
    for (const c of rows) {
      const key = c.parent_id ?? null;
      const arr = m.get(key) ?? [];
      arr.push(c);
      m.set(key, arr);
    }
    for (const arr of m.values()) arr.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
    return m;
  }, [rows]);

  // Recursive descendant product count per category id.
  const descendantCount = useCallback((id: string): number => {
    const node = byId.get(id);
    if (!node) return 0;
    let n = productCounts[node.slug] ?? 0;
    for (const child of childrenById.get(id) ?? []) n += descendantCount(child.id);
    return n;
  }, [byId, childrenById, productCounts]);

  // Filter: when searching, find matches + their ancestor chain so the tree still resolves.
  const visibleIds = useMemo(() => {
    if (!q.trim()) return null;
    const needle = q.trim().toLowerCase();
    const matches = rows.filter((c) =>
      c.name.toLowerCase().includes(needle) || c.slug.toLowerCase().includes(needle)
    );
    const visible = new Set<string>();
    for (const m of matches) {
      visible.add(m.id);
      for (const a of ancestorIds(rows, m.id)) visible.add(a);
      // also include descendants of matches so a parent hit reveals its children
      for (const d of descendantIds(rows, m.id)) visible.add(d);
    }
    return visible;
  }, [q, rows]);

  // While searching, auto-expand every ancestor of a match.
  const effectiveExpanded = useMemo(() => {
    if (!visibleIds) return expanded;
    return new Set([...expanded, ...visibleIds]);
  }, [expanded, visibleIds]);

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const expandAll = () => setExpanded(new Set(rows.map((c) => c.id)));
  const collapseAll = () => setExpanded(new Set());

  // Cycle guard for the parent picker.
  const invalidParentIds = useMemo(() => {
    if (!form.id) return new Set<string>();
    const blocked = descendantIds(rows, form.id);
    blocked.add(form.id);
    return blocked;
  }, [rows, form.id]);

  const parentOptions = useMemo(() =>
    flattenTree(rows).filter(({ node }) => !invalidParentIds.has(node.id)),
    [rows, invalidParentIds],
  );

  const openNew = (parent_id: string | null = null) => { setForm({ ...blank, parent_id }); setOpen(true); };
  const openEdit = (c: Category) => {
    setForm({ id: c.id, name: c.name, slug: c.slug, sort_order: c.sort_order, parent_id: c.parent_id });
    setOpen(true);
  };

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
      // Auto-expand the new node's parent so it's visible.
      if (form.parent_id) setExpanded((p) => new Set([...p, form.parent_id!]));
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    const kids = childrenById.get(id) ?? [];
    const msg = kids.length > 0
      ? `Delete this category? Its ${kids.length} subcategor${kids.length === 1 ? "y" : "ies"} will become top-level. Products using it will keep the label as text.`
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

  const roots = childrenById.get(null) ?? [];
  const orphans = rows.filter((c) => c.parent_id && !byId.has(c.parent_id));

  const renderNode = (node: Category, depth: number) => {
    if (visibleIds && !visibleIds.has(node.id)) return null;
    const kids = childrenById.get(node.id) ?? [];
    const hasKids = kids.length > 0;
    const isOpen = effectiveExpanded.has(node.id);
    const count = descendantCount(node.id);
    return (
      <div key={node.id}>
        <div
          className={cn(
            "group flex items-center gap-1 rounded-md px-1.5 py-1.5 hover:bg-accent/50",
            depth > 0 && "border-l border-border/60",
          )}
          style={{ marginLeft: depth === 0 ? 0 : depth * 16 }}
        >
          <Button
            size="icon"
            variant="ghost"
            className="h-6 w-6 shrink-0"
            onClick={() => hasKids && toggle(node.id)}
            aria-label={hasKids ? (isOpen ? "Collapse" : "Expand") : undefined}
            disabled={!hasKids}
          >
            {hasKids ? (
              isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />
            ) : (
              <span className="block h-1.5 w-1.5 rounded-full bg-border" />
            )}
          </Button>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="truncate text-sm font-medium capitalize">{node.name}</span>
            <span className="hidden font-mono text-[10px] text-muted-foreground/70 sm:inline">{node.slug}</span>
          </div>
          <span className="tabular-nums shrink-0 text-xs text-muted-foreground">
            {count} {count === 1 ? "product" : "products"}
          </span>
          <div className="ml-2 flex shrink-0 items-center opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              onClick={() => openNew(node.id)}
              title="Add subcategory"
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => openEdit(node)} title="Edit">
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-destructive"
              onClick={() => remove(node.id)}
              title="Delete"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
        {hasKids && isOpen && (
          <div>{kids.map((k) => renderNode(k, depth + 1))}</div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <Tag className="h-5 w-5 text-primary" /> Categories
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {total.toLocaleString()} total · nest subcategories as deep as you need
          </p>
        </div>
        <Button onClick={() => openNew(null)}><Plus className="mr-1.5 h-4 w-4" /> New category</Button>
      </div>

      <Card className="p-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Search categories…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-8" />
          </div>
          <Button size="sm" variant="outline" onClick={expandAll} disabled={loading || rows.length === 0}>
            Expand all
          </Button>
          <Button size="sm" variant="outline" onClick={collapseAll} disabled={loading || expanded.size === 0}>
            Collapse all
          </Button>
        </div>
      </Card>

      <Card className="p-2">
        {loading ? (
          <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading…
          </div>
        ) : roots.length === 0 && orphans.length === 0 ? (
          <div className="py-12 text-center text-sm text-muted-foreground">
            No categories yet. Click <span className="font-medium">New category</span> to add one.
          </div>
        ) : (
          <div className="space-y-0.5">
            {roots.map((r) => renderNode(r, 0))}
            {orphans.length > 0 && (
              <div className="mt-2 border-t border-border pt-2">
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Orphaned (parent missing)
                </div>
                {orphans.map((o) => renderNode(o, 0))}
              </div>
            )}
          </div>
        )}
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{form.id ? "Edit category" : "New category"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="mb-1 block text-xs">Name</Label>
              <Input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Men's Watches" />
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
                  {parentOptions.map(({ node, depth }) => (
                    <SelectItem key={node.id} value={node.id}>
                      <span style={{ paddingLeft: depth * 12 }} className="inline-flex items-center gap-1">
                        {depth > 0 && <span className="text-muted-foreground">↳</span>}
                        {node.name}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-xs text-muted-foreground">Pick any category to nest under it. Leave empty for top-level.</p>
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
