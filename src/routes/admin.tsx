import { createFileRoute, Link, Outlet, useLocation } from "@tanstack/react-router";
import { PesewaLoader, PesewaLoaderBlock } from "@/components/pesewa-loader";
import { useEffect, useState } from "react";
import {
  Shield, LayoutDashboard, Package, Store, Tag, History, MousePointerClick,
  Users, Settings, Server, LogOut, Menu, X, Bot, Activity,
} from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin")({
  component: AdminLayout,
  head: () => ({
    meta: [
      { title: "Admin — Every Pesewa" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
});

type NavItem = {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
};

const NAV: NavItem[] = [
  { to: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { to: "/admin/products", label: "Products", icon: Package },
  { to: "/admin/categories", label: "Categories", icon: Tag },
  { to: "/admin/vendors", label: "Vendors", icon: Store },
  { to: "/admin/vendor-claims", label: "Vendor requests", icon: Shield },
  { to: "/admin/prices", label: "Prices", icon: Tag },
  { to: "/admin/scrape-targets", label: "Scrape targets", icon: Bot },
  { to: "/admin/scrape-activity", label: "Scrape activity", icon: Activity },
  { to: "/admin/history", label: "Price history", icon: History },
  { to: "/admin/clicks", label: "Click events", icon: MousePointerClick },
  { to: "/admin/users", label: "Users", icon: Users },
  { to: "/admin/settings", label: "Site settings", icon: Settings },
  { to: "/admin/system", label: "Cron & secrets", icon: Server },
];

function AdminLayout() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const location = useLocation();

  const loadAdminRole = async (userId: string) => {
    const roleQuery = supabase
      .from("user_roles").select("id").eq("user_id", userId).eq("role", "admin").maybeSingle();
    const timeout = new Promise<{ data: null; error: Error }>((resolve) => {
      window.setTimeout(() => resolve({ data: null, error: new Error("role_check_timeout") }), 8000);
    });
    const { data: r, error } = await Promise.race([roleQuery, timeout]);
    return !error && Boolean(r);
  };

  // Close mobile nav on route change
  useEffect(() => { setNavOpen(false); }, [location.pathname]);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      const sessionQuery = supabase.auth.getSession();
      const timeout = new Promise<{ data: { session: null }; error: Error }>((resolve) => {
        window.setTimeout(() => resolve({ data: { session: null }, error: new Error("session_timeout") }), 8000);
      });
      const { data, error } = await Promise.race([sessionQuery, timeout]);
      if (!mounted) return;
      if (error) {
        setUser(null);
        setIsAdmin(false);
        setAuthLoading(false);
        return;
      }
      const u = data.session?.user ?? null;
      setUser(u);
      if (u) {
        const admin = await loadAdminRole(u.id);
        if (mounted) setIsAdmin(admin);
      } else {
        setIsAdmin(false);
      }
      setAuthLoading(false);
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      const u = session?.user ?? null;
      setUser(u);
      if (!u) {
        setIsAdmin(false);
        setAuthLoading(false);
        return;
      }
      void loadAdminRole(u.id).then((admin) => {
        if (mounted) {
          setIsAdmin(admin);
          setAuthLoading(false);
        }
      });
    });
    return () => { mounted = false; sub.subscription.unsubscribe(); };
  }, []);

  if (authLoading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <Card className="p-6"><PesewaLoader inline size={44} label="Loading admin…" /></Card>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <Card className="p-6">
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-primary">
            <Shield className="h-4 w-4" /> Admin
          </div>
          <h1 className="mt-1 text-2xl font-semibold">Sign in required</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            You need to{" "}
            <Link to="/alerts" className="font-medium text-primary hover:underline">sign in</Link>
            {" "}first. After signing in, return to <code className="rounded bg-muted px-1.5 py-0.5 text-xs">/admin</code>.
          </p>
        </Card>
      </div>
    );
  }

  // Allow access to /admin (dashboard) for non-admins so they can claim first admin slot
  // For other routes, gate by isAdmin
  const onDashboard = location.pathname === "/admin" || location.pathname === "/admin/";
  if (isAdmin === false && !onDashboard) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <Card className="p-6">
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-warning">
            <Shield className="h-4 w-4" /> Forbidden
          </div>
          <h1 className="mt-1 text-2xl font-semibold">Admin access required</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            You&apos;re signed in as <span className="font-medium text-foreground">{user.email}</span> but you don&apos;t have the admin role.
          </p>
          <div className="mt-4 flex gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/admin">Go to admin dashboard</Link>
            </Button>
            <Button variant="ghost" size="sm" onClick={() => supabase.auth.signOut()}>
              <LogOut className="mr-2 h-3.5 w-3.5" /> Sign out
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-[1400px] gap-6 px-4 py-6 sm:px-6">
      {/* Mobile nav toggle */}
      <button
        type="button"
        className="fixed bottom-5 right-5 z-40 inline-flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg lg:hidden"
        onClick={() => setNavOpen((s) => !s)}
        aria-label="Toggle admin menu"
      >
        {navOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 w-60 shrink-0 overflow-y-auto border-r border-border bg-surface px-3 py-6 transition-transform lg:sticky lg:top-6 lg:z-auto lg:h-[calc(100vh-3rem)] lg:translate-x-0 lg:bg-transparent",
          navOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="mb-4 px-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
            <Shield className="h-3.5 w-3.5" /> Admin
          </div>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{user.email}</p>
        </div>
        <nav className="space-y-0.5">
          {NAV.map((item) => {
            const active = item.exact
              ? location.pathname === item.to || location.pathname === `${item.to}/`
              : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
            const LinkAny = Link as unknown as React.ComponentType<{
              to: string;
              className?: string;
              children?: React.ReactNode;
            }>;
            return (
              <LinkAny
                key={item.to}
                to={item.to}
                className={cn(
                  "flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm transition-colors",
                  active
                    ? "bg-primary/10 font-medium text-primary"
                    : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                  isAdmin === false && item.to !== "/admin" && "pointer-events-none opacity-40"
                )}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </LinkAny>
            );
          })}
        </nav>
        <div className="mt-6 border-t border-border pt-4">
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-muted-foreground"
            onClick={() => supabase.auth.signOut()}
          >
            <LogOut className="mr-2 h-3.5 w-3.5" /> Sign out
          </Button>
          <Link
            to="/"
            className="mt-1 flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            ← Back to site
          </Link>
        </div>
      </aside>

      {/* Backdrop */}
      {navOpen ? (
        <button
          type="button"
          className="fixed inset-0 z-20 bg-background/60 backdrop-blur-sm lg:hidden"
          onClick={() => setNavOpen(false)}
          aria-label="Close menu"
        />
      ) : null}

      {/* Content */}
      <main className="min-w-0 flex-1">
        <Outlet />
      </main>
    </div>
  );
}
