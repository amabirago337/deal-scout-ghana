import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import { History, Loader2, Plus, Trash2, Loader2 as L } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { adminFetch } from "@/lib/admin-fetch";
import { formatGHS } from "@/lib/format";

export const Route = createFileRoute("/admin/history")({ component: HistoryAdmin });

type HistoryRow = {
  id: string; product_id: string; vendor_id: string; price_ghs: number; recorded_at: string;
  products: { name: string; slug: string } | null;
  vendors: { name: string; slug: string } | null;
};
type Lookup = { products: Array<{ id: string; name: string; slug: string }>; vendors: Array<{ id: string; name: string; slug: string }> };

function HistoryAdmin() {
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [total, setTotal] = useState(0);
  const [productFilter, setProductFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lookup, setLookup] = useState<Lookup>({ products: [], vendors: [] });
  const [form, setForm] = useState({ product_id: "", vendor_id: "", price_ghs: "", recorded_at: "" });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ resource: "history", limit: "200" });
      if (productFilter) params.set("product_id", productFilter);
      const r = await adminFetch<{ rows: HistoryRow[]; total: number }>(`/api/admin/resources?${params}`);
      setRows(r.rows);
      setTotal(r.total);
    } catch (e) { toast.error((e as Error).message); }
    finally { setLoading(false); }
  }, [productFilter]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    void adminFetch<Lookup>("/api/admin/resources?resource=lookups").then(setLookup).catch(() => {});
  }, []);

  const save = async () => {
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        product_id: form.product_id, vendor_id: form.vendor_id, price_ghs: Number(form.price_ghs),
      };
      if (form.recorded_at) payload.recorded_at = new Date(form.recorded_at).toISOString();
      if (!payload.product_id || !payload.vendor_id || !(payload.price_ghs as number)) throw new Error("All fields required");
      await adminFetch("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "history", action: "create", payload }),
      });
      toast.success("History entry added");
      setOpen(false);
      setForm({ product_id: "", vendor_id: "", price_ghs: "", recorded_at: "" });
      await load();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  const remove = async (id: string) => {
    if (!confirm("Delete history entry?")) return;
    try {
      await adminFetch("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "history", action: "delete", payload: { id } }),
      });
      toast.success("Deleted");
      await load();
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight"><History className="h-5 w-5 text-primary" /> Price history</h1>
          <p className="mt-1 text-sm text-muted-foreground">{total.toLocaleString()} entries</p>
        </div>
        <Button onClick={() => setOpen(true)}><Plus className="mr-1.5 h-4 w-4" /> Add entry</Button>
      </div>

      <Card className="p-3">
        <Select value={productFilter || "_all"} onValueChange={(v) => setProductFilter(v === "_all" ? "" : v)}>
          <SelectTrigger><SelectValue placeholder="Filter by product" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="_all">All products</SelectItem>
            {lookup.products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Recorded</TableHead>
                <TableHead>Product</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground"><L className="mr-2 inline h-4 w-4 animate-spin" /> Loading…</TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">No history yet</TableCell></TableRow>
              ) : rows.map((h) => (
                <TableRow key={h.id}>
                  <TableCell className="text-xs text-muted-foreground">{new Date(h.recorded_at).toLocaleString()}</TableCell>
                  <TableCell className="font-medium">{h.products?.name ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{h.vendors?.name ?? "—"}</TableCell>
                  <TableCell className="text-right tabular-nums font-semibold">{formatGHS(h.price_ghs)}</TableCell>
                  <TableCell className="text-right">
                    <Button size="icon" variant="ghost" className="text-destructive" onClick={() => remove(h.id)}><Trash2 className="h-4 w-4" /></Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add history entry</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="mb-1 block text-xs">Product</Label>
              <Select value={form.product_id} onValueChange={(v) => setForm({ ...form, product_id: v })}>
                <SelectTrigger><SelectValue placeholder="Pick product" /></SelectTrigger>
                <SelectContent>{lookup.products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="mb-1 block text-xs">Vendor</Label>
              <Select value={form.vendor_id} onValueChange={(v) => setForm({ ...form, vendor_id: v })}>
                <SelectTrigger><SelectValue placeholder="Pick vendor" /></SelectTrigger>
                <SelectContent>{lookup.vendors.map((v) => <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="mb-1 block text-xs">Price (GHS)</Label>
              <Input type="number" step="0.01" value={form.price_ghs} onChange={(e) => setForm({ ...form, price_ghs: e.target.value })} />
            </div>
            <div>
              <Label className="mb-1 block text-xs">Recorded at (optional, defaults to now)</Label>
              <Input type="datetime-local" value={form.recorded_at} onChange={(e) => setForm({ ...form, recorded_at: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button onClick={save} disabled={busy}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Add</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
