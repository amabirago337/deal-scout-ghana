import { Link } from "@tanstack/react-router";
import { Search, Bell, LayoutGrid, Flame, GitCompareArrows, Bookmark, ArrowRight, Store } from "lucide-react";

const navLinks = [
  { to: "/vendor", label: "Sell on Deal Scout", icon: Store },
  { to: "/categories", label: "Categories", icon: LayoutGrid },
  { to: "/deals", label: "Deals", icon: Flame },
  { to: "/compare", label: "Compare", icon: GitCompareArrows },
  { to: "/saved-searches", label: "Saved searches", icon: Bookmark },
  { to: "/alerts", label: "Price alerts", icon: Bell },
] as const;

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 bg-background">
      <div className="mx-auto flex h-[72px] max-w-[1400px] items-center gap-4 px-4 sm:px-8">
        <Link to="/" className="flex shrink-0 items-center gap-1 text-xl font-extrabold tracking-tighter">
          <span className="display">PriceWise</span>
          <span className="grid h-6 w-6 place-items-center rounded-full bg-pink text-[11px] font-extrabold text-foreground">
            GH
          </span>
        </Link>

        <form action="/search" method="get" className="relative flex-1 sm:max-w-3xl">
          <input
            name="q"
            type="search"
            placeholder="Search 1000s of products…"
            className="h-12 w-full rounded-full border-[1.5px] border-foreground bg-card pl-5 pr-14 text-[15px] font-medium outline-none placeholder:font-normal placeholder:text-muted-foreground focus:ring-4 focus:ring-pink/50"
          />
          <button
            type="submit"
            aria-label="Search"
            className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90"
          >
            <Search className="h-4 w-4" strokeWidth={2.5} />
          </button>
        </form>

        <div className="ml-auto hidden shrink-0 items-center gap-2 lg:flex">
          <Link
            to="/alerts"
            className="btn-outline-ink inline-flex items-center gap-2 px-4 py-2 text-sm"
          >
            <Bell className="h-4 w-4" strokeWidth={2.5} />
            My alerts
          </Link>
          <Link to="/deals" className="btn-ink inline-flex items-center gap-1.5 px-4 py-2 text-sm">
            Today&apos;s deals
            <ArrowRight className="h-4 w-4" strokeWidth={2.5} />
          </Link>
        </div>
      </div>

      <nav className="border-y border-border bg-card">
        <div className="mx-auto flex max-w-[1400px] items-center gap-1 overflow-x-auto px-4 py-1.5 sm:px-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {navLinks.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className="flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-sm font-bold tracking-tight text-foreground transition-colors hover:bg-secondary"
              activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary" }}
            >
              <l.icon className="h-4 w-4" strokeWidth={2.5} />
              {l.label}
            </Link>
          ))}
        </div>
      </nav>
    </header>
  );
}
