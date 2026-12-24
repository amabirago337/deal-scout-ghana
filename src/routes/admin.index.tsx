import { createFileRoute, Link } from "@tanstack/react-router";
import { PesewaLoader, PesewaLoaderBlock } from "@/components/pesewa-loader";
import { useEffect, useState, useCallback } from "react";
import {
  BarChart3, Package, Store, Tag, Users, MousePointerClick, Bell, AlertTriangle, PackageX, Sparkles, Server, UserPlus, Shield, Bot,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, PieChart, Pie, Cell, Legend } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { formatGHS } from "@/lib/format";

export const Route = createFileRoute("/admin/")({ component: DashboardPage });

type Dashboard = {
  counts: {
    products: number; vendors: number; prices: number; activeAlerts: number;
    clicks30d: number; clicks7d: number; users: number; stalePrices: number; outOfStock: number;
  };
  labelCounts: Record<string, number>;
  topVendors: Array<{ id: string; name: string; clicks: number }>;
  dailyClicks: Array<{ date: string; count: number }>;
  recentAlerts: Array<{
    id: string; target_price_ghs: number; created_at: string; product_id: string;
    products: { name: string; slug: string } | null;
  }>;
  scrape?: {
    lastRunAt: string | null; lastStatus: string | null;
    runs24h: number; applied24h: number; needsReview24h: number; failed24h: number;
  };
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) throw new Error("Not signed in");
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(init?.headers ?? {}) },
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
  return json as T;
}

function DashboardPage() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [adminCount, setAdminCount] = useState<number | null>(null);
  const [bootBusy, setBootBusy] = useState(false);
  const [promote, setPromote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await api<Dashboard>("/api/admin/dashboard");
      setData(d);
    } catch (e) {
      setError((e as Error).message);
      // Probably not admin yet — fetch admin count via /api/admin (works for non-admins too)
      try {
        const s = await api<{ adminCount: number }>("/api/admin");
        setAdminCount(s.adminCount);
      } catch { /* ignore */ }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const claimAdmin = async () => {
    setBootBusy(true);
    try {
      await api("/api/admin", { method: "POST", body: JSON.stringify({ action: "claim_first_admin" }) });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBootBusy(false);
    }
  };

  const doPromote = async () => {
    if (!promote) return;
    setBootBusy(true);
    try {
      await api("/api/admin", { method: "POST", body: JSON.stringify({ action: "promote", email: promote }) });
      setPromote("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBootBusy(false);
    }
  };

  if (loading) return <Card className="p-6"><PesewaLoader inline size={44} label="Loading dashboard…" /></Card>;

  // Bootstrap state — no admins exist yet
  if (!data && adminCount === 0) {
    return (
      <div className="space-y-4">
        <Header title="Welcome to Every Pesewa admin" subtitle="No admins exist yet — claim the first slot below." />
        <Card className="border-primary/40 bg-primary/5 p-5">
          <div className="flex items-center gap-2 font-semibold">
            <Shield className="h-4 w-4 text-primary" /> Claim first admin
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            After this, only existing admins can promote others.
          </p>
          <Button className="mt-3" disabled={bootBusy} onClick={claimAdmin}>
            {bootBusy ? "Working…" : "Claim admin role"}
          </Button>
        </Card>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="space-y-4">
        <Header title="Admin" subtitle="You don't have admin access." />
        <Card className="p-5 text-sm">
          <div className="flex items-center gap-2 font-semibold">
            <Shield className="h-4 w-4 text-warning" /> Forbidden
          </div>
          <p className="mt-1 text-muted-foreground">{error ?? "Ask an existing admin to promote you."}</p>
        </Card>
      </div>
    );
  }

  const c = data.counts;
  const labelData = [
    { name: "Great deal", value: data.labelCounts.great_deal ?? 0, color: "var(--color-success)" },
    { name: "Fair", value: data.labelCounts.fair ?? 0, color: "var(--color-chart-3)" },
    { name: "Overpriced", value: data.labelCounts.overpriced ?? 0, color: "var(--color-destructive)" },
  ];

  return (
    <div className="space-y-6">
      <Header title="Dashboard" subtitle="Platform health at a glance — refreshed live." />

      {/* KPI grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi icon={Package} label="Products" value={c.products} href="/admin/products" />
        <Kpi icon={Store} label="Vendors" value={c.vendors} href="/admin/vendors" />
        <Kpi icon={Tag} label="Price entries" value={c.prices} href="/admin/prices" />
        <Kpi icon={Users} label="Users" value={c.users} href="/admin/users" />
        <Kpi icon={MousePointerClick} label="Clicks (7d)" value={c.clicks7d} sub={`${c.clicks30d} in 30d`} href="/admin/clicks" />
        <Kpi icon={Bell} label="Active alerts" value={c.activeAlerts} />
        <Kpi icon={AlertTriangle} label="Stale prices" value={c.stalePrices} tone={c.stalePrices > 0 ? "warn" : undefined} sub=">7 days old" href="/admin/prices" />
        <Kpi icon={PackageX} label="Out of stock" value={c.outOfStock} tone={c.outOfStock > 0 ? "warn" : undefined} href="/admin/prices" />
      </div>

      {/* Charts row */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <BarChart3 className="h-4 w-4 text-primary" /> Daily affiliate clicks (14 days)
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer>
              <BarChart data={data.dailyClicks} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }} tickFormatter={(d) => d.slice(5)} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }} />
                <Tooltip contentStyle={{ background: "var(--color-popover)", border: "1px solid var(--color-border)", borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="count" fill="var(--color-primary)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="h-4 w-4 text-primary" /> Deal label mix
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={labelData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={2}>
                  {labelData.map((d, i) => <Cell key={i} fill={d.color} />)}
                </Pie>
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Scrape activity widget */}
      {data.scrape ? (
        <Card className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Bot className="mt-0.5 h-5 w-5 text-primary" />
            <div>
              <div className="text-sm font-semibold">Auto-scrape</div>
              <div className="text-xs text-muted-foreground">
                {data.scrape.lastRunAt
                  ? `Last run ${timeAgo(data.scrape.lastRunAt)} · ${data.scrape.lastStatus ?? "—"}`
                  : "No runs yet"}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <Stat label="24h" value={data.scrape.runs24h} />
            <Stat label="Applied" value={data.scrape.applied24h} />
            <Stat label="Needs review" value={data.scrape.needsReview24h} tone={data.scrape.needsReview24h > 0 ? "warn" : undefined} />
            <Stat label="Failed" value={data.scrape.failed24h} tone={data.scrape.failed24h > 0 ? "warn" : undefined} />
            {data.scrape.needsReview24h > 0 ? (
              <a href="/admin/scrape-activity?status=needs_review" className="text-warning hover:underline">Review {data.scrape.needsReview24h} →</a>
            ) : null}
            <a href="/admin/scrape-activity" className="text-primary hover:underline">Open activity →</a>
          </div>
        </Card>
      ) : null}

      {/* Top vendors + recent alerts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <Store className="h-4 w-4 text-primary" /> Top vendors by clicks (30d)
          </div>
          {data.topVendors.length === 0 ? (
            <p className="text-xs text-muted-foreground">No clicks recorded yet.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {data.topVendors.map((v) => (
                <li key={v.id} className="flex items-center justify-between py-2">
                  <span className="truncate">{v.name}</span>
                  <span className="tabular-nums font-semibold">{v.clicks}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <Bell className="h-4 w-4 text-primary" /> Latest alerts
          </div>
          {data.recentAlerts.length === 0 ? (
            <p className="text-xs text-muted-foreground">No alerts yet.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {data.recentAlerts.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="truncate">{a.products?.name ?? "—"}</span>
                  <span className="shrink-0 tabular-nums text-xs text-muted-foreground">{formatGHS(Number(a.target_price_ghs))}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Promote user shortcut */}
      <Card className="p-5">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <UserPlus className="h-4 w-4 text-primary" /> Promote user to admin
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="flex-1">
            <Label htmlFor="promote" className="sr-only">Email</Label>
            <Input id="promote" type="email" placeholder="user@example.com" value={promote} onChange={(e) => setPromote(e.target.value)} />
          </div>
          <Button disabled={bootBusy || !promote} onClick={doPromote}>Promote</Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Need to manage cron & secrets? <Link to="/admin" className="text-primary hover:underline">Open Cron & secrets →</Link>
          {" · "}<Server className="inline h-3 w-3" />
        </p>
      </Card>
    </div>
  );
}

function Header({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
    </div>
  );
}

function Kpi({
  icon: Icon, label, value, sub, tone, href,
}: {
  icon: typeof BarChart3; label: string; value: number; sub?: string; tone?: "warn"; href?: string;
}) {
  const inner = (
    <Card className={cn("p-4 transition-colors", href && "hover:border-primary/40")}>
      <div className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-muted-foreground">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className={cn("mt-1 text-2xl font-semibold tabular-nums", tone === "warn" && "text-warning")}>
        {value.toLocaleString()}
      </div>
      {sub ? <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div> : null}
    </Card>
  );
  // Use plain anchor to avoid TanStack typed-route strictness for cross-section links.
  return href ? <a href={href} className="block">{inner}</a> : inner;
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "warn" }) {
  return (
    <div className="flex flex-col items-end">
      <span className={cn("font-semibold tabular-nums", tone === "warn" && "text-warning")}>{value.toLocaleString()}</span>
      <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</span>
    </div>
  );
}

function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.round(ms / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}
