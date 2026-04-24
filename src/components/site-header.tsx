import { Link } from "@tanstack/react-router";
import { Search, Bell, Tag } from "lucide-react";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="grid h-7 w-7 place-items-center rounded-md bg-primary text-primary-foreground">
            <Tag className="h-4 w-4" strokeWidth={2.5} />
          </span>
          <span className="hidden sm:inline">PriceWise</span>
          <span className="hidden text-xs font-normal text-muted-foreground sm:inline">GH</span>
        </Link>

        <form action="/search" method="get" className="relative ml-2 flex-1 max-w-xl">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            name="q"
            type="search"
            placeholder="Search phones, TVs, laptops…"
            className="h-9 w-full rounded-md border border-input bg-surface pl-9 pr-3 text-sm placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </form>

        <nav className="hidden items-center gap-1 text-sm md:flex">
          <Link
            to="/deals"
            className="rounded-md px-3 py-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            activeProps={{ className: "text-foreground bg-accent" }}
          >
            Deals
          </Link>
          <Link
            to="/alerts"
            className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            activeProps={{ className: "text-foreground bg-accent" }}
          >
            <Bell className="h-3.5 w-3.5" />
            Alerts
          </Link>
        </nav>
      </div>
    </header>
  );
}
