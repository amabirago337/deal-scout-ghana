import { createFileRoute } from "@tanstack/react-router";
import { PesewaLoader, PesewaLoaderBlock } from "@/components/pesewa-loader";
import { useEffect, useState, useCallback } from "react";
import { Key, RefreshCw, PlayCircle, AlertCircle, CheckCircle2, Clock, Server, Bot } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { adminFetch } from "@/lib/admin-fetch";
import { cn } from "@/lib/utils";

type AdminStatus = {
  adminCount: number;
  bearerConfigured: boolean;
  bearerUpdatedAt: string | null;
  lastRecomputeAt: string | null;
  scoredProducts: number;
  cronSchedule: string;
  isAdmin: boolean;
};

export const Route = createFileRoute("/admin/system")({ component: SystemPage });

async function adminApi<T>(method: "GET" | "POST", body?: unknown): Promise<T> {
  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) throw new Error("Not signed in");
  const res = await fetch("/api/admin", {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json()) as { error?: string } & T;
  if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
  return json;
}

function SystemPage() {
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const refresh = useCallback(async () => {
    try { setStatus(await adminApi<AdminStatus>("GET")); }
    catch (e) { setMsg({ kind: "err", text: (e as Error).message }); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const run = async (label: string, action: () => Promise<unknown>) => {
    setBusy(label); setMsg(null);
    try { await action(); setMsg({ kind: "ok", text: `${label} completed.` }); await refresh(); }
    catch (e) { setMsg({ kind: "err", text: (e as Error).message }); }
    finally { setBusy(null); }
  };

  if (!status) return <Card className="p-6"><PesewaLoader inline size={44} label="Loading…" /></Card>;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Server className="h-5 w-5 text-primary" /> Cron &amp; secrets
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">Manage the bearer token and trigger deal recomputes.</p>
      </div>

      {msg ? (
        <Card className={cn(
          "flex items-start gap-2 p-3 text-sm",
          msg.kind === "ok" ? "border-success/40 bg-success/5 text-success" : "border-destructive/40 bg-destructive/5 text-destructive",
        )}>
          {msg.kind === "ok" ? <CheckCircle2 className="mt-0.5 h-4 w-4" /> : <AlertCircle className="mt-0.5 h-4 w-4" />}
          <span>{msg.text}</span>
        </Card>
      ) : null}

      <Card className="grid gap-4 p-5 sm:grid-cols-2">
        <Stat icon={<Clock className="h-4 w-4" />} label="Cron schedule" value={status.cronSchedule} hint="Calls /api/public/recompute-deals" />
        <Stat icon={<Key className="h-4 w-4" />} label="Bearer token"
          value={status.bearerConfigured ? "Configured" : "Not set"}
          tone={status.bearerConfigured ? "ok" : "warn"}
          hint={status.bearerUpdatedAt ? `Updated ${new Date(status.bearerUpdatedAt).toLocaleString()}` : "Generate one to enable the cron"}
        />
        <Stat icon={<CheckCircle2 className="h-4 w-4" />} label="Scored products" value={String(status.scoredProducts)} hint="Rows in deal_scores" />
        <Stat icon={<RefreshCw className="h-4 w-4" />} label="Last recompute"
          value={status.lastRecomputeAt ? new Date(status.lastRecomputeAt).toLocaleString() : "Never"}
          hint="Most recent deal_scores.updated_at"
        />
      </Card>

      <Card className="space-y-3 p-5">
        <h2 className="font-semibold">Actions</h2>
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy !== null} onClick={() => run("Generate bearer", () => adminApi("POST", { action: "rotate_bearer" }))}>
            <Key className="mr-2 h-4 w-4" />
            {status.bearerConfigured ? "Rotate bearer token" : "Generate bearer token"}
          </Button>
          <Button variant="secondary" disabled={busy !== null} onClick={() => run("Recompute deals", () => adminApi("POST", { action: "trigger_recompute" }))}>
            <PlayCircle className="mr-2 h-4 w-4" /> Run recompute now
          </Button>
          <Button variant="outline" disabled={busy !== null} onClick={() => void refresh()}>
            <RefreshCw className="mr-2 h-4 w-4" /> Refresh
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          The bearer token authorises the hourly pg_cron job calling the public endpoint. Manual runs execute the SQL function directly.
        </p>
      </Card>

      <ScrapeCronCard />
    </div>
  );
}

type ScrapeCronStatus = { rows: Array<{ jobname: string; schedule: string; active: boolean }> };

function ScrapeCronCard() {
  const [status, setStatus] = useState<ScrapeCronStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setStatus(await adminFetch<ScrapeCronStatus>("/api/admin/scrape/schedule", { method: "POST", body: JSON.stringify({ action: "status" }) })); }
    catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const job = status?.rows[0];
  const action = async (act: "schedule" | "unschedule") => {
    setBusy(true); setErr(null);
    try { await adminFetch("/api/admin/scrape/schedule", { method: "POST", body: JSON.stringify({ action: act }) }); await load(); }
    catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  return (
    <Card className="space-y-3 p-5">
      <h2 className="flex items-center gap-2 font-semibold"><Bot className="h-4 w-4" /> Auto price scraping</h2>
      <p className="text-xs text-muted-foreground">
        When scheduled, the system scrapes every enabled target every 6 hours and updates prices automatically (with a 50% sanity guard). Manual runs are always available on the Scrape Targets page.
      </p>
      {err ? <div className="text-xs text-destructive">{err}</div> : null}
      <div className="text-sm">
        Status: {job ? (
          <span className="font-medium text-success">Scheduled — <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{job.schedule}</code> {job.active ? "(active)" : "(paused)"}</span>
        ) : <span className="font-medium text-warning">Not scheduled</span>}
      </div>
      <div className="flex gap-2">
        {job ? (
          <Button variant="outline" disabled={busy} onClick={() => action("unschedule")}>Unschedule</Button>
        ) : (
          <Button disabled={busy} onClick={() => action("schedule")}>Schedule every 6 hours</Button>
        )}
        <Button variant="ghost" disabled={busy} onClick={() => void load()}><RefreshCw className="mr-2 h-4 w-4" /> Refresh</Button>
      </div>
    </Card>
  );
}

function Stat({ icon, label, value, hint, tone }: {
  icon: React.ReactNode; label: string; value: string; hint?: string; tone?: "ok" | "warn";
}) {
  return (
    <div>
      <div className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-muted-foreground">{icon}{label}</div>
      <div className={cn("mt-1 text-base font-semibold tabular-nums", tone === "ok" && "text-success", tone === "warn" && "text-warning")}>{value}</div>
      {hint ? <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  );
}
