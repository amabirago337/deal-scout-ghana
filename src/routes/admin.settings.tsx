import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Settings, Loader2, Plus, Trash2, Save } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { adminFetch } from "@/lib/admin-fetch";

export const Route = createFileRoute("/admin/settings")({ component: SettingsAdmin });

type FooterLink = { label: string; href: string };
type SettingsRow = {
  trending_count: number;
  site_tagline: string;
  footer_links: FooterLink[];
  featured_categories: string[];
};

const ALL_CATEGORIES = ["phones", "tvs", "laptops", "audio", "appliances"];

function SettingsAdmin() {
  const [data, setData] = useState<SettingsRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [newLinkLabel, setNewLinkLabel] = useState("");
  const [newLinkHref, setNewLinkHref] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const r = await adminFetch<{ row: SettingsRow }>("/api/admin/resources?resource=settings");
        setData({
          trending_count: r.row.trending_count ?? 6,
          site_tagline: r.row.site_tagline ?? "",
          footer_links: Array.isArray(r.row.footer_links) ? r.row.footer_links : [],
          featured_categories: Array.isArray(r.row.featured_categories) ? r.row.featured_categories : [],
        });
      } catch (e) { toast.error((e as Error).message); }
      finally { setLoading(false); }
    })();
  }, []);

  const save = async () => {
    if (!data) return;
    setBusy(true);
    try {
      await adminFetch("/api/admin/resources", {
        method: "POST",
        body: JSON.stringify({ resource: "settings", action: "update", payload: data }),
      });
      toast.success("Settings saved");
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  const toggleCategory = (c: string) => {
    if (!data) return;
    const has = data.featured_categories.includes(c);
    setData({ ...data, featured_categories: has ? data.featured_categories.filter((x) => x !== c) : [...data.featured_categories, c] });
  };

  const addLink = () => {
    if (!data) return;
    if (!newLinkLabel.trim() || !newLinkHref.trim()) return;
    setData({ ...data, footer_links: [...data.footer_links, { label: newLinkLabel.trim(), href: newLinkHref.trim() }] });
    setNewLinkLabel(""); setNewLinkHref("");
  };
  const removeLink = (i: number) => {
    if (!data) return;
    setData({ ...data, footer_links: data.footer_links.filter((_, idx) => idx !== i) });
  };

  if (loading || !data) return <Card className="p-6 text-sm text-muted-foreground"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" /> Loading…</Card>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight"><Settings className="h-5 w-5 text-primary" /> Site settings</h1>
          <p className="mt-1 text-sm text-muted-foreground">Public homepage configuration.</p>
        </div>
        <Button onClick={save} disabled={busy}>{busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />} Save changes</Button>
      </div>

      <Card className="space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label className="mb-1 block text-xs">Trending products on homepage</Label>
            <Input type="number" min={1} max={50} value={data.trending_count} onChange={(e) => setData({ ...data, trending_count: Number(e.target.value) || 6 })} />
          </div>
          <div>
            <Label className="mb-1 block text-xs">Site tagline</Label>
            <Input value={data.site_tagline} onChange={(e) => setData({ ...data, site_tagline: e.target.value })} />
          </div>
        </div>

        <div>
          <Label className="mb-2 block text-xs">Featured categories</Label>
          <div className="flex flex-wrap gap-2">
            {ALL_CATEGORIES.map((c) => {
              const active = data.featured_categories.includes(c);
              return (
                <button
                  key={c} type="button" onClick={() => toggleCategory(c)}
                  className="transition-opacity"
                >
                  <Badge variant={active ? "default" : "outline"} className="cursor-pointer capitalize">{c}</Badge>
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      <Card className="space-y-4 p-5">
        <div>
          <Label className="mb-1 block text-sm font-semibold">Footer links</Label>
          <p className="text-xs text-muted-foreground">Shown in the site footer.</p>
        </div>
        {data.footer_links.length === 0 ? (
          <p className="text-xs text-muted-foreground">No links yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {data.footer_links.map((l, i) => (
              <li key={i} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="truncate">
                  <span className="font-medium">{l.label}</span>
                  <span className="ml-2 font-mono text-xs text-muted-foreground">{l.href}</span>
                </span>
                <Button size="icon" variant="ghost" className="text-destructive" onClick={() => removeLink(i)}><Trash2 className="h-4 w-4" /></Button>
              </li>
            ))}
          </ul>
        )}
        <div className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
          <Input placeholder="Label" value={newLinkLabel} onChange={(e) => setNewLinkLabel(e.target.value)} />
          <Input placeholder="https://… or /path" value={newLinkHref} onChange={(e) => setNewLinkHref(e.target.value)} />
          <Button variant="outline" onClick={addLink}><Plus className="mr-1.5 h-4 w-4" /> Add</Button>
        </div>
      </Card>
    </div>
  );
}
