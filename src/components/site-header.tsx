import { Link } from "@tanstack/react-router";
import { Search, Bell, Tag, LayoutGrid, Flame } from "lucide-react";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:gap-5 sm:px-6">
        <Link to="/" className="flex shrink-0 items-center gap-2 text-lg font-bold tracking-tight">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-primary text-primary-foreground">
            <Tag className="h-4 w-4" strokeWidth={2.75} />
          </span>
          <span className="hidden sm:inline">
            PriceWise<span className="text-primary">GH</span>
          </span>
        </Link>

        <form action="/search" method="get" className="relative flex-1 sm:max-w-2xl">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            name="q"
            type="search"
            placeholder="Search for a product, brand or category…"
            className="h-11 w-full rounded-full border border-input bg-surface pl-11 pr-24 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-primary focus:bg-background focus:ring-4 focus:ring-primary/10"
          />
          <button
            type="submit"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full bg-primary px-4 py-1.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
          >
            Search
          </button>
        </form>

        <nav className="ml-auto hidden items-center gap-1 text-sm font-medium md:flex">
          <Link
            to="/categories"
            className="flex items-center gap-1.5 rounded-full px-3 py-2 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            activeProps={{ className: "text-primary bg-accent" }}
          >
            <LayoutGrid className="h-4 w-4" />
            Categories
          </Link>
          <Link
            to="/deals"
            className="flex items-center gap-1.5 rounded-full px-3 py-2 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            activeProps={{ className: "text-primary bg-accent" }}
          >
            <Flame className="h-4 w-4" />
            Deals
          </Link>
          <Link
            to="/alerts"
            className="flex items-center gap-1.5 rounded-full px-3 py-2 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            activeProps={{ className: "text-primary bg-accent" }}
          >
            <Bell className="h-4 w-4" />
            Alerts
          </Link>
        </nav>
      </div>
    </header>
  );
}
