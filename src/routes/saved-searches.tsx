// Saved search alerts: user defines a query (optionally with attribute filters
// + max price) and we'll watch new listings/price changes. Notifications can be
// emailed or sent via WhatsApp (number stored on profile). Sender is a future
// worker; this page handles CRUD + queues. WhatsApp banner is shown until the
// provider is provisioned.
import { PesewaLoader, PesewaLoaderBlock } from "@/components/pesewa-loader";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Bell, BellOff, MessageCircle, Mail, Trash2, LogOut, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { parseQuery } from "@/lib/query-parser";
import { formatGHS } from "@/lib/format";
import { toast } from "sonner";
import type { User } from "@supabase/supabase-js";

export const Route = createFileRoute("/saved-searches")({
  component: SavedSearchesPage,
  head: () => ({
    meta: [
      { title: "Saved search alerts — Every Pesewa" },
      { name: "description", content: "Save a search and get pinged when any matching variant hits your target price." },
      { name: "robots", content: "noindex,follow" },
    ],
  }),
});

type SavedSearch = {
  id: string;
  label: string | null;
  query: string;
  attributes: Record<string, string>;
  category: string | null;
  max_price_ghs: number | null;
  active: boolean;
  notify_email: boolean;
  notify_whatsapp: boolean;
  last_notified_at: string | null;
  created_at: string;
};

function SavedSearchesPage() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setUser(data.session?.user ?? null);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setUser(s?.user ?? null));
    return () => { mounted = false; sub.subscription.unsubscribe(); };
  }, []);

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-primary">
            <Search className="h-4 w-4" /> Saved searches
          </div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Watch any search</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Save a query like <span className="text-foreground">&quot;used iphone 17 pro 256gb&quot;</span> and we&apos;ll
            notify you when any matching variant drops below your target price.
          </p>
          <div className="mt-3 flex gap-2 text-xs">
            <Link to="/alerts" className="text-primary hover:underline">← Per-product alerts</Link>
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
        <Card className="mt-6 p-6">
          <p className="text-sm text-muted-foreground">
            <Link to="/alerts" className="text-primary hover:underline">Sign in</Link> to create saved searches.
          </p>
        </Card>
      ) : (
        <SavedSearchesList user={user} />
      )}
    </div>
  );
}

function SavedSearchesList({ user }: { user: User }) {
  const [rows, setRows] = useState<SavedSearch[]>([]);
  const [loading, setLoading] = useState(true);
  const [waNumber, setWaNumber] = useState<string>("");
  const [waLoaded, setWaLoaded] = useState(false);

  const refresh = async () => {
    const { data } = await supabase
      .from("saved_searches" as never)
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    setRows((data ?? []) as unknown as SavedSearch[]);
    setLoading(false);
  };

  const loadProfile = async () => {
    const { data } = await supabase
      .from("profiles")
      .select("whatsapp_number" as never)
      .eq("id", user.id)
      .maybeSingle();
    setWaNumber(((data as unknown as { whatsapp_number: string | null } | null)?.whatsapp_number) ?? "");
    setWaLoaded(true);
  };

  useEffect(() => { void refresh(); void loadProfile(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [user.id]);

  const saveWa = async () => {
    const cleaned = waNumber.trim();
    const { error } = await supabase
      .from("profiles")
      .update({ whatsapp_number: cleaned || null } as never)
      .eq("id", user.id);
    if (error) toast.error(error.message);
    else toast.success("WhatsApp number saved");
  };

  return (
    <>
      <NewSavedSearchForm user={user} onCreated={refresh} hasWa={!!waNumber.trim()} />

      <Card className="mt-6 p-5">
        <div className="flex items-center gap-2">
          <MessageCircle className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold">WhatsApp number</h2>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          For WhatsApp delivery. We&apos;re finalising our WhatsApp provider; in the meantime we&apos;ll queue
          notifications and send them as soon as it&apos;s live. Email alerts work today.
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Input
            type="tel"
            placeholder="+233 24 123 4567"
            value={waNumber}
            onChange={(e) => setWaNumber(e.target.value)}
            disabled={!waLoaded}
          />
          <Button onClick={saveWa} disabled={!waLoaded}>Save</Button>
        </div>
      </Card>

      <Separator className="my-6" />

      {loading ? (
        <Card className="p-6"><PesewaLoader inline size={44} label="Loading saved searches…" /></Card>
      ) : rows.length === 0 ? (
        <Card className="p-8 text-center">
          <Search className="mx-auto h-8 w-8 text-muted-foreground" />
          <h2 className="mt-3 font-semibold">No saved searches yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">Create one above to start watching for deals.</p>
        </Card>
      ) : (
        <Card className="overflow-hidden p-0">
          <ul className="divide-y divide-border">
            {rows.map((s) => <SavedSearchRow key={s.id} row={s} onChange={refresh} />)}
          </ul>
        </Card>
      )}
    </>
  );
}

function NewSavedSearchForm({ user, onCreated, hasWa }: { user: User; onCreated: () => Promise<void>; hasWa: boolean }) {
  const [query, setQuery] = useState("");
  const [label, setLabel] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [notifyWhatsapp, setNotifyWhatsapp] = useState(false);
  const [busy, setBusy] = useState(false);

  const parsed = useMemo(() => parseQuery(query), [query]);

  const save = async () => {
    if (!query.trim()) { toast.error("Enter a query first"); return; }
    if (notifyWhatsapp && !hasWa) { toast.error("Add your WhatsApp number below first"); return; }
    setBusy(true);
    const { error } = await supabase.from("saved_searches" as never).insert({
      user_id: user.id,
      label: label.trim() || null,
      query: query.trim(),
      attributes: parsed.attributes,
      max_price_ghs: maxPrice ? Number(maxPrice) : null,
      notify_email: notifyEmail,
      notify_whatsapp: notifyWhatsapp,
      active: true,
    } as never);
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Saved search created");
    setQuery(""); setLabel(""); setMaxPrice("");
    await onCreated();
  };

  return (
    <Card className="mt-6 p-5">
      <h2 className="text-sm font-semibold">Create a saved search</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label htmlFor="ss-query" className="mb-1.5 block text-xs">Search query</Label>
          <Input
            id="ss-query"
            placeholder="used iphone 17 pro 256gb"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {Object.keys(parsed.attributes).length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1">
              {Object.entries(parsed.attributes).map(([k, v]) => (
                <Badge key={k} variant="outline" className="text-xs">
                  {k}: {v}
                </Badge>
              ))}
            </div>
          ) : null}
        </div>
        <div>
          <Label htmlFor="ss-label" className="mb-1.5 block text-xs">Label (optional)</Label>
          <Input id="ss-label" placeholder="My phone hunt" value={label} onChange={(e) => setLabel(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="ss-max" className="mb-1.5 block text-xs">Max price (GHS)</Label>
          <Input
            id="ss-max"
            type="number"
            inputMode="numeric"
            min={1}
            placeholder="Optional"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2 sm:col-span-2">
          <Switch id="ss-email" checked={notifyEmail} onCheckedChange={setNotifyEmail} />
          <Label htmlFor="ss-email" className="text-xs"><Mail className="mr-1 inline h-3 w-3" /> Email</Label>
          <Switch id="ss-wa" checked={notifyWhatsapp} onCheckedChange={setNotifyWhatsapp} />
          <Label htmlFor="ss-wa" className="text-xs"><MessageCircle className="mr-1 inline h-3 w-3" /> WhatsApp</Label>
        </div>
      </div>
      <Button onClick={save} disabled={busy} className="mt-4 w-full sm:w-auto">
        {busy ? "Saving…" : "Create saved search"}
      </Button>
    </Card>
  );
}

function SavedSearchRow({ row, onChange }: { row: SavedSearch; onChange: () => Promise<void> }) {
  const toggle = async () => {
    await supabase.from("saved_searches" as never).update({ active: !row.active } as never).eq("id", row.id);
    await onChange();
  };
  const remove = async () => {
    if (!confirm("Delete this saved search?")) return;
    await supabase.from("saved_searches" as never).delete().eq("id", row.id);
    await onChange();
  };

  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium">{row.label ?? row.query}</span>
          {!row.active ? <Badge variant="outline" className="text-xs">paused</Badge> : null}
        </div>
        <div className="mt-1 text-xs text-muted-foreground">
          Query: <span className="text-foreground">{row.query}</span>
          {row.max_price_ghs ? <> · max <span className="tabular-nums text-foreground">{formatGHS(Number(row.max_price_ghs))}</span></> : null}
        </div>
        {Object.keys(row.attributes ?? {}).length > 0 ? (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {Object.entries(row.attributes).map(([k, v]) => (
              <Badge key={k} variant="outline" className="text-xs">{k}: {v}</Badge>
            ))}
          </div>
        ) : null}
        <div className="mt-1 flex flex-wrap gap-2 text-xs text-muted-foreground">
          {row.notify_email ? <span><Mail className="mr-0.5 inline h-3 w-3" />email</span> : null}
          {row.notify_whatsapp ? <span><MessageCircle className="mr-0.5 inline h-3 w-3" />WhatsApp</span> : null}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button variant="ghost" size="sm" onClick={toggle} title={row.active ? "Pause" : "Resume"}>
          {row.active ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
        </Button>
        <Button variant="ghost" size="sm" onClick={remove} title="Delete">
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </li>
  );
}
