import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import { MousePointerClick, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { adminFetch } from "@/lib/admin-fetch";

export const Route = createFileRoute("/admin/clicks")({ component: ClicksAdmin });

type ClickRow = {
  id: string; created_at: string; product_id: string; vendor_id: string;
  user_id: string | null; referrer: string | null;
  products: { name: string; slug: string } | null;
  vendors: { name: string; slug: string } | null;
};
type Lookup = { products: Array<{ id: string; name: string }>; vendors: Array<{ id: string; name: string }> };

function ClicksAdmin() {
  const [rows, setRows] = useState<ClickRow[]>([]);
  const [total, setTotal] = useState(0);
  const [productFilter, setProductFilter] = useState("");
  const [vendorFilter, setVendorFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [lookup, setLookup] = useState<Lookup>({ products: [], vendors: [] });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ resource: "clicks", limit: "300" });
      if (productFilter) params.set("product_id", productFilter);
      if (vendorFilter) params.set("vendor_id", vendorFilter);
      const r = await adminFetch<{ rows: ClickRow[]; total: number }>(`/api/admin/resources?${params}`);
      setRows(r.rows);
      setTotal(r.total);
    } catch (e) { toast.error((e as Error).message); }
    finally { setLoading(false); }
  }, [productFilter, vendorFilter]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    void adminFetch<Lookup>("/api/admin/resources?resource=lookups").then(setLookup).catch(() => {});
  }, []);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight"><MousePointerClick className="h-5 w-5 text-primary" /> Click events</h1>
        <p className="mt-1 text-sm text-muted-foreground">{total.toLocaleString()} events</p>
      </div>

      <Card className="grid gap-3 p-3 sm:grid-cols-2">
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
                <TableHead>When</TableHead>
                <TableHead>Product</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Referrer</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" /> Loading…</TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">No clicks yet</TableCell></TableRow>
              ) : rows.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{new Date(c.created_at).toLocaleString()}</TableCell>
                  <TableCell className="font-medium">{c.products?.name ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{c.vendors?.name ?? "—"}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{c.user_id ? c.user_id.slice(0, 8) : "anon"}</TableCell>
                  <TableCell className="max-w-[260px] truncate text-xs text-muted-foreground">{c.referrer ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}
