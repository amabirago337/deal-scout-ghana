import { createFileRoute, Link } from "@tanstack/react-router";
import { LazyImage } from "@/components/lazy-image";
import { PesewaLoader, PesewaLoaderBlock } from "@/components/pesewa-loader";
import { useEffect, useState } from "react";
import { Bell, BellOff, Trash2, LogOut, Mail } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatGHS } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { User } from "@supabase/supabase-js";

export const Route = createFileRoute("/alerts")({
  component: AlertsPage,
  head: () => ({
    meta: [
      { title: "Price Alerts — Every Pesewa" },
      { name: "description", content: "Track products and get an email the moment a vendor in Ghana drops the price below your target." },
      { name: "robots", content: "noindex,follow" },
    ],
  }),
});

type AlertRow = {
  id: string;
  target_price_ghs: number;
  active: boolean;
  created_at: string;
  product_id: string;
  variant_id: string | null;
  variant_label: string | null;
  product: { name: string; slug: string; image_url: string | null; brand: string } | null;
};

function AlertsPage() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      const { data } = await supabase.auth.getSession();
      if (!mounted) return;
      setUser(data.session?.user ?? null);
      setLoading(false);
    };
    void init();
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
            <Bell className="h-4 w-4" /> Price alerts
          </div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Your tracked products</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            We&apos;ll email you the moment any vendor drops below your target price.
          </p>
          <div className="mt-2 text-xs">
            <Link to="/saved-searches" className="text-primary hover:underline">Or set up a saved search →</Link>
          </div>
        </div>
        {user ? (
          <Button variant="outline" size="sm" onClick={() => supabase.auth.signOut()}>
            <LogOut className="mr-2 h-3.5 w-3.5" /> Sign out
          </Button>
        ) : null}
      </div>

      {loading ? (
        <Card className="mt-6 p-6"><PesewaLoader inline size={44} label="Loading…" /></Card>
      ) : !user ? (
        <AuthCard />
      ) : (
        <AlertsList user={user} />
      )}
    </div>
  );
}

function AuthCard() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setErr(null);
    if (mode === "signup") {
      const redirectUrl = `${window.location.origin}/alerts`;
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: redirectUrl },
      });
      if (error) setErr(error.message);
      else setMsg("Check your email to confirm your account.");
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setErr(error.message);
    }
    setBusy(false);
  };

  return (
    <Card className="mt-6 p-6">
      <div className="mb-4 flex items-center gap-2">
        <Mail className="h-4 w-4 text-primary" />
        <h2 className="font-semibold">{mode === "signin" ? "Sign in to manage alerts" : "Create an account"}</h2>
      </div>
      <form onSubmit={submit} className="space-y-3">
        <div>
          <Label htmlFor="email" className="mb-1.5 block text-xs">Email</Label>
          <Input
            id="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </div>
        <div>
          <Label htmlFor="password" className="mb-1.5 block text-xs">Password</Label>
          <Input
            id="password"
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 6 characters"
          />
        </div>
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Working…" : mode === "signin" ? "Sign in" : "Create account"}
        </Button>
        {err ? <p className="text-xs text-destructive">{err}</p> : null}
        {msg ? <p className="text-xs text-muted-foreground">{msg}</p> : null}
      </form>
      <div className="mt-4 text-center text-xs text-muted-foreground">
        {mode === "signin" ? (
          <>New here?{" "}
            <button type="button" onClick={() => setMode("signup")} className="text-primary hover:underline">
              Create an account
            </button>
          </>
        ) : (
          <>Already have an account?{" "}
            <button type="button" onClick={() => setMode("signin")} className="text-primary hover:underline">
              Sign in
            </button>
          </>
        )}
      </div>
    </Card>
  );
}

function AlertsList({ user }: { user: User }) {
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    const { data } = await supabase
      .from("price_alerts")
      .select("id, target_price_ghs, active, created_at, product_id, variant_id, products(name, slug, image_url, brand)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    type Row = {
      id: string;
      target_price_ghs: number | string;
      active: boolean;
      created_at: string;
      product_id: string;
      variant_id: string | null;
      products: { name: string; slug: string; image_url: string | null; brand: string } | null;
    };

    const rows = (data ?? []) as Row[];
    const variantIds = Array.from(new Set(rows.map((r) => r.variant_id).filter((v): v is string => !!v)));
    let labelMap = new Map<string, string>();
    if (variantIds.length > 0) {
      const { data: vData } = await supabase
        .from("variants" as never)
        .select("id, attributes, sku")
        .in("id", variantIds);
      labelMap = new Map(
        ((vData ?? []) as unknown as Array<{ id: string; attributes: Record<string, string>; sku: string }>).map((v) => [
          v.id,
          Object.values(v.attributes ?? {}).join(" · ") || v.sku,
        ])
      );
    }

    setAlerts(
      rows.map((r) => ({
        id: r.id,
        target_price_ghs: Number(r.target_price_ghs),
        active: r.active,
        created_at: r.created_at,
        product_id: r.product_id,
        variant_id: r.variant_id,
        variant_label: r.variant_id ? labelMap.get(r.variant_id) ?? null : null,
        product: r.products,
      }))
    );
    setLoading(false);
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const toggle = async (id: string, active: boolean) => {
    await supabase.from("price_alerts").update({ active: !active }).eq("id", id);
    await refresh();
  };

  const remove = async (id: string) => {
    await supabase.from("price_alerts").delete().eq("id", id);
    await refresh();
  };

  if (loading) {
    return <Card className="mt-6 p-6"><PesewaLoader inline size={44} label="Loading your alerts…" /></Card>;
  }

  if (alerts.length === 0) {
    return (
      <Card className="mt-6 p-8 text-center">
        <Bell className="mx-auto h-8 w-8 text-muted-foreground" />
        <h2 className="mt-3 font-semibold">No alerts yet</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Open any product page and tap <span className="font-medium text-foreground">Create alert</span> to get notified.
        </p>
        <Button asChild className="mt-4">
          <Link to="/deals" search={{ category: "all" }}>Browse deals</Link>
        </Button>
      </Card>
    );
  }

  return (
    <Card className="mt-6 overflow-hidden p-0">
      <ul className="divide-y divide-border">
        {alerts.map((a) => (
          <li key={a.id} className="flex items-center gap-3 px-4 py-3">
            <Link
              to="/product/$slug"
              params={{ slug: a.product?.slug ?? "" }}
              className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-surface-elevated"
            >
              {a.product?.image_url ? (
                <LazyImage src={a.product.image_url} alt={a.product.name} className="h-full w-full object-cover" />
              ) : null}
            </Link>
            <div className="min-w-0 flex-1">
              <Link
                to="/product/$slug"
                params={{ slug: a.product?.slug ?? "" }}
                className="block truncate text-sm font-medium hover:text-primary"
              >
                {a.product?.name ?? "Removed product"}
                {a.variant_label ? <span className="ml-1.5 text-xs text-muted-foreground">· {a.variant_label}</span> : null}
              </Link>
              <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                <span>Notify when below</span>
                <span className="tabular-nums font-semibold text-foreground">
                  {formatGHS(a.target_price_ghs)}
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5",
                    a.active ? "bg-success/15 text-success" : "bg-muted text-muted-foreground"
                  )}
                >
                  {a.active ? "active" : "paused"}
                </span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => toggle(a.id, a.active)}
                title={a.active ? "Pause alert" : "Resume alert"}
              >
                {a.active ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => remove(a.id)} title="Delete alert">
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
