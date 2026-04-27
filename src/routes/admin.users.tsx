import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import { Users, Loader2, Search, Shield, ShieldOff, CheckCircle2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { adminFetch } from "@/lib/admin-fetch";

export const Route = createFileRoute("/admin/users")({ component: UsersAdmin });

type UserRow = {
  id: string; email: string; created_at: string; last_sign_in_at: string | null;
  roles: string[]; alerts_count: number; email_confirmed: boolean;
};

function UsersAdmin() {
  const [rows, setRows] = useState<UserRow[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ resource: "users", limit: "200" });
      if (q) params.set("q", q);
      const r = await adminFetch<{ rows: UserRow[]; total: number }>(`/api/admin/resources?${params}`);
      setRows(r.rows);
      setTotal(r.total);
    } catch (e) { toast.error((e as Error).message); }
    finally { setLoading(false); }
  }, [q]);

  useEffect(() => { void load(); }, [load]);

  const setRole = async (user_id: string, role: "admin", action: "set_role" | "unset_role") => {
    setBusyId(user_id);
    try {
      await adminFetch("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "users", action, payload: { user_id, role } }),
      });
      toast.success(action === "set_role" ? "Promoted" : "Demoted");
      await load();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusyId(null); }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight"><Users className="h-5 w-5 text-primary" /> Users</h1>
        <p className="mt-1 text-sm text-muted-foreground">{total.toLocaleString()} accounts</p>
      </div>

      <Card className="p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search by email…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-8" />
        </div>
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Roles</TableHead>
                <TableHead className="text-right">Alerts</TableHead>
                <TableHead>Verified</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead>Last seen</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" /> Loading…</TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">No users</TableCell></TableRow>
              ) : rows.map((u) => {
                const isAdmin = u.roles.includes("admin");
                return (
                  <TableRow key={u.id}>
                    <TableCell className="font-medium">{u.email}</TableCell>
                    <TableCell>
                      {u.roles.length === 0 ? <span className="text-xs text-muted-foreground">user</span> :
                        u.roles.map((r) => <Badge key={r} variant={r === "admin" ? "default" : "outline"} className="mr-1 capitalize">{r}</Badge>)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{u.alerts_count}</TableCell>
                    <TableCell>{u.email_confirmed ? <CheckCircle2 className="h-4 w-4 text-success" /> : <span className="text-xs text-muted-foreground">no</span>}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{new Date(u.created_at).toLocaleDateString()}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{u.last_sign_in_at ? new Date(u.last_sign_in_at).toLocaleDateString() : "—"}</TableCell>
                    <TableCell className="text-right">
                      {isAdmin ? (
                        <Button size="sm" variant="ghost" disabled={busyId === u.id} onClick={() => setRole(u.id, "admin", "unset_role")}>
                          {busyId === u.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <ShieldOff className="mr-1 h-3.5 w-3.5" />} Demote
                        </Button>
                      ) : (
                        <Button size="sm" variant="outline" disabled={busyId === u.id} onClick={() => setRole(u.id, "admin", "set_role")}>
                          {busyId === u.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Shield className="mr-1 h-3.5 w-3.5" />} Make admin
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}
