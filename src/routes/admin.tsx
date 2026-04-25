import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import {
  Shield, Key, RefreshCw, PlayCircle, AlertCircle, CheckCircle2, Clock, UserPlus, LogOut,
} from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

export const Route = createFileRoute("/admin")({
  component: AdminPage,
  head: () => ({
    meta: [
      { title: "Admin — PriceWise GH" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
});

async function adminApi<T>(method: "GET" | "POST", body?: unknown): Promise<T> {
  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) throw new Error("Not signed in");
  const res = await fetch("/api/admin", {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json()) as { error?: string } & T;
  if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
  return json;
}

function AdminPage() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setUser(data.session?.user ?? null);
      setAuthLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ?? null);
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-primary">
            <Shield className="h-4 w-4" /> Admin
          </div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Deal recompute control</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage the hourly cron job that refreshes deal scores and the bearer token it uses to call the public endpoint.
          </p>
        </div>
        {user ? (
          <Button variant="outline" size="sm" onClick={() => supabase.auth.signOut()}>
            <LogOut className="mr-2 h-3.5 w-3.5" /> Sign out
          </Button>
        ) : null}
      </div>

      {authLoading ? (
        <Card className="mt-6 p-6 text-sm text-muted-foreground">Loading…</Card>
      ) : !user ? (
        <Card className="mt-6 p-6">
          <p className="text-sm">
            You need to{" "}
            <Link to="/alerts" className="font-medium text-primary hover:underline">
              sign in
            </Link>{" "}
            first. After signing in, return to <code className="rounded bg-muted px-1.5 py-0.5 text-xs">/admin</code>.
          </p>
        </Card>
      ) : (
        <AdminPanel user={user} />
      )}
    </div>
  );
}

function AdminPanel({ user }: { user: User }) {
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [promoteEmail, setPromoteEmail] = useState("");

  const refresh = useCallback(async () => {
    try {
      const s = await adminApi<AdminStatus>("GET");
      setStatus(s);
    } catch (e) {
      setMsg({ kind: "err", text: (e as Error).message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const run = async (label: string, action: () => Promise<unknown>) => {
    setBusy(label);
    setMsg(null);
    try {
      await action();
      setMsg({ kind: "ok", text: `${label} completed.` });
      await refresh();
    } catch (e) {
      setMsg({ kind: "err", text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  if (loading || !status) {
    return <Card className="mt-6 p-6 text-sm text-muted-foreground">Loading status…</Card>;
  }

  const noAdmins = status.adminCount === 0;

  return (
    <div className="mt-6 space-y-4">
      {msg ? (
        <Card
          className={cn(
            "flex items-start gap-2 p-3 text-sm",
            msg.kind === "ok" ? "border-success/40 bg-success/5 text-success" : "border-destructive/40 bg-destructive/5 text-destructive",
          )}
        >
          {msg.kind === "ok" ? <CheckCircle2 className="mt-0.5 h-4 w-4" /> : <AlertCircle className="mt-0.5 h-4 w-4" />}
          <span>{msg.text}</span>
        </Card>
      ) : null}

      {/* Bootstrap card */}
      {noAdmins ? (
        <Card className="border-primary/40 bg-primary/5 p-5">
          <div className="flex items-center gap-2 font-semibold">
            <Shield className="h-4 w-4 text-primary" /> No admins yet
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Claim the first admin slot for <span className="font-medium text-foreground">{user.email}</span>. After this, only existing admins can promote others.
          </p>
          <Button
            className="mt-3"
            disabled={busy !== null}
            onClick={() => run("Claim admin", () => adminApi("POST", { action: "claim_first_admin" }))}
          >
            {busy === "Claim admin" ? "Working…" : "Claim admin role"}
          </Button>
        </Card>
      ) : !status.isAdmin ? (
        <Card className="p-5 text-sm">
          You are signed in as <span className="font-medium">{user.email}</span> but you are not an admin. Ask an existing admin to promote you.
        </Card>
      ) : null}

      {status.isAdmin ? (
        <>
          {/* Status grid */}
          <Card className="grid gap-4 p-5 sm:grid-cols-2">
            <Stat
              label="Cron schedule"
              value={status.cronSchedule}
              hint="Calls /api/public/recompute-deals"
              icon={<Clock className="h-4 w-4" />}
            />
            <Stat
              label="Bearer token"
              value={status.bearerConfigured ? "Configured" : "Not set"}
              tone={status.bearerConfigured ? "ok" : "warn"}
              hint={
                status.bearerUpdatedAt
                  ? `Updated ${new Date(status.bearerUpdatedAt).toLocaleString()}`
                  : "Generate one to enable the cron"
              }
              icon={<Key className="h-4 w-4" />}
            />
            <Stat
              label="Scored products"
              value={String(status.scoredProducts)}
              hint="Rows in deal_scores"
              icon={<CheckCircle2 className="h-4 w-4" />}
            />
            <Stat
              label="Last recompute"
              value={status.lastRecomputeAt ? new Date(status.lastRecomputeAt).toLocaleString() : "Never"}
              hint="Most recent deal_scores.updated_at"
              icon={<RefreshCw className="h-4 w-4" />}
            />
          </Card>

          {!status.bearerConfigured ? (
            <Card className="border-warning/40 bg-warning/5 p-4 text-sm">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 text-warning" />
                <div>
                  <div className="font-semibold text-foreground">Bearer token missing</div>
                  <p className="mt-1 text-muted-foreground">
                    The hourly cron job is scheduled but cannot authenticate yet. Click <span className="font-medium text-foreground">Generate bearer token</span> below — it stores a fresh random secret in the database and the cron picks it up immediately, no env variable needed.
                  </p>
                </div>
              </div>
            </Card>
          ) : null}

          {/* Actions */}
          <Card className="space-y-3 p-5">
            <h2 className="font-semibold">Actions</h2>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={busy !== null}
                onClick={() => run("Generate bearer", () => adminApi("POST", { action: "rotate_bearer" }))}
              >
                <Key className="mr-2 h-4 w-4" />
                {status.bearerConfigured ? "Rotate bearer token" : "Generate bearer token"}
              </Button>
              <Button
                variant="secondary"
                disabled={busy !== null}
                onClick={() => run("Recompute deals", () => adminApi("POST", { action: "trigger_recompute" }))}
              >
                <PlayCircle className="mr-2 h-4 w-4" />
                Run recompute now
              </Button>
              <Button variant="outline" disabled={busy !== null} onClick={() => void refresh()}>
                <RefreshCw className="mr-2 h-4 w-4" /> Refresh
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Manual runs execute the SQL function directly — they don&apos;t need the bearer token.
              The bearer is only used by the scheduled pg_cron job calling the public endpoint.
            </p>
          </Card>

          {/* Promote */}
          <Card className="space-y-3 p-5">
            <h2 className="flex items-center gap-2 font-semibold">
              <UserPlus className="h-4 w-4" /> Promote another user to admin
            </h2>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="flex-1">
                <Label htmlFor="promote-email" className="sr-only">Email</Label>
                <Input
                  id="promote-email"
                  type="email"
                  placeholder="user@example.com"
                  value={promoteEmail}
                  onChange={(e) => setPromoteEmail(e.target.value)}
                />
              </div>
              <Button
                disabled={busy !== null || !promoteEmail}
                onClick={() => run("Promote user", async () => {
                  await adminApi("POST", { action: "promote", email: promoteEmail });
                  setPromoteEmail("");
                })}
              >
                Promote
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              The user must already have signed up at least once.
            </p>
          </Card>

          {/* Docs */}
          <Card className="space-y-2 p-5 text-sm">
            <h2 className="font-semibold">How automation works</h2>
            <ol className="ml-4 list-decimal space-y-1 text-muted-foreground">
              <li>A pg_cron job runs every hour at minute 0 (UTC).</li>
              <li>It POSTs to <code className="rounded bg-muted px-1 py-0.5 text-xs">/api/public/recompute-deals</code> with the stored bearer token.</li>
              <li>The endpoint verifies the token and runs <code className="rounded bg-muted px-1 py-0.5 text-xs">recompute_deal_scores()</code>.</li>
              <li>Deal scores update; the storefront reflects new prices on next request.</li>
            </ol>
            <p className="text-muted-foreground">
              Rotate the bearer any time — the cron job reads it through a security-definer helper at run time, so no schedule edit is needed.
            </p>
          </Card>
        </>
      ) : null}
    </div>
  );
}

function Stat({
  label, value, hint, icon, tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: React.ReactNode;
  tone?: "default" | "ok" | "warn";
}) {
  return (
    <div>
      <div className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-muted-foreground">
        {icon}
        {label}
      </div>
      <div
        className={cn(
          "mt-1 text-base font-semibold tabular-nums",
          tone === "ok" && "text-success",
          tone === "warn" && "text-warning",
        )}
      >
        {value}
      </div>
      {hint ? <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  );
}
