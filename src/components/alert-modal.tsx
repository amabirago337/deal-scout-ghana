import { useEffect, useState } from "react";
import { PesewaLoader, PesewaLoaderBlock } from "@/components/pesewa-loader";
import { Bell, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatGHS } from "@/lib/format";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";

type Props = {
  open: boolean;
  onClose: () => void;
  productId: string;
  productName: string;
  currentPrice: number;
};

export function AlertModal({ open, onClose, productId, productName, currentPrice }: Props) {
  const suggested = Math.max(1, Math.round(currentPrice * 0.9));
  const [target, setTarget] = useState<string>(String(suggested));
  const [submitting, setSubmitting] = useState(false);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");

  useEffect(() => {
    if (!open) return;
    setTarget(String(suggested));
    void supabase.auth.getSession().then(({ data }) => setAuthed(!!data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => setAuthed(!!session));
    return () => sub.subscription.unsubscribe();
  }, [open, suggested]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const fn = authMode === "signin" ? supabase.auth.signInWithPassword : supabase.auth.signUp;
      const { error } = await fn.call(supabase.auth, {
        email,
        password,
        ...(authMode === "signup"
          ? { options: { emailRedirectTo: `${window.location.origin}/alerts` } }
          : {}),
      });
      if (error) throw error;
      if (authMode === "signup") {
        toast.success("Check your email to confirm, then come back to set your alert.");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sign-in failed";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSave = async () => {
    const value = Number(target);
    if (!Number.isFinite(value) || value <= 0) {
      toast.error("Enter a valid target price.");
      return;
    }
    setSubmitting(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) {
        toast.error("Sign in to save alerts.");
        return;
      }
      const res = await fetch("/api/alerts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ product_id: productId, target_price_ghs: value }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `Failed (${res.status})`);
      }
      toast.success(`Alert set at ${formatGHS(value)}`);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save alert";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md rounded-xl border border-border bg-surface p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute right-3 top-3 rounded-md p-1 text-muted-foreground hover:bg-surface-elevated hover:text-foreground"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-primary">
          <Bell className="h-4 w-4" /> Price drop alert
        </div>
        <h3 className="mt-1 line-clamp-2 text-lg font-semibold">{productName}</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Current best: <span className="tabular font-medium text-foreground">{formatGHS(currentPrice)}</span>
        </p>

        {authed === null ? (
          <div className="mt-6"><PesewaLoader inline size={40} label="Loading…" /></div>
        ) : !authed ? (
          <form onSubmit={handleAuth} className="mt-5 space-y-3">
            <p className="text-sm text-muted-foreground">
              {authMode === "signin" ? "Sign in" : "Create an account"} to receive alerts by email.
            </p>
            <div>
              <Label htmlFor="alert-email">Email</Label>
              <Input
                id="alert-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="alert-password">Password</Label>
              <Input
                id="alert-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1"
              />
            </div>
            <Button type="submit" disabled={submitting} className="w-full">
              {submitting ? "Working…" : authMode === "signin" ? "Sign in" : "Create account"}
            </Button>
            <button
              type="button"
              onClick={() => setAuthMode((m) => (m === "signin" ? "signup" : "signin"))}
              className="block w-full text-center text-xs text-muted-foreground hover:text-foreground"
            >
              {authMode === "signin" ? "Need an account? Sign up" : "Have an account? Sign in"}
            </button>
          </form>
        ) : (
          <div className="mt-5 space-y-3">
            <div>
              <Label htmlFor="alert-target">Notify me when price drops below</Label>
              <div className="relative mt-1">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                  GHS
                </span>
                <Input
                  id="alert-target"
                  type="number"
                  inputMode="decimal"
                  min={1}
                  step="any"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  className="pl-12"
                />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Suggested: {formatGHS(suggested)} (10% off current)
              </p>
            </div>
            <Button onClick={handleSave} disabled={submitting} className="w-full">
              {submitting ? "Saving…" : "Set alert"}
            </Button>
            <Link
              to="/alerts"
              className="block text-center text-xs text-muted-foreground hover:text-foreground"
            >
              Manage all alerts
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
