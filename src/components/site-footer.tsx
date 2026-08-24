import { Link } from "@tanstack/react-router";
import { Tag } from "lucide-react";

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t border-border bg-surface">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="grid gap-10 md:grid-cols-4">
          <div>
            <div className="mb-3 flex items-center gap-2 text-base font-bold tracking-tight">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-primary text-primary-foreground">
                <Tag className="h-3.5 w-3.5" strokeWidth={2.75} />
              </span>
              <span>PriceWise<span className="text-primary">GH</span></span>
            </div>
            <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
              Ghana&apos;s independent price-comparison service. We track vendor prices daily so you
              never overpay.
            </p>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-semibold">Browse</h4>
            <ul className="space-y-2 text-sm">
              <li><Link to="/categories" className="text-muted-foreground hover:text-primary">All categories</Link></li>
              <li><Link to="/deals" className="text-muted-foreground hover:text-primary">Today&apos;s deals</Link></li>
              <li><Link to="/compare" className="text-muted-foreground hover:text-primary">Compare variants</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-semibold">Your account</h4>
            <ul className="space-y-2 text-sm">
              <li><Link to="/alerts" className="text-muted-foreground hover:text-primary">Price alerts</Link></li>
              <li><Link to="/saved-searches" className="text-muted-foreground hover:text-primary">Saved searches</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-semibold">Spread the word</h4>
            <a
              href="https://wa.me/?text=Compare%20prices%20across%20Ghanaian%20vendors%20on%20PriceWise%20GH"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:border-primary hover:text-primary"
            >
              Share on WhatsApp
            </a>
          </div>
        </div>
        <div className="mt-12 flex flex-col gap-2 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>&copy; {new Date().getFullYear()} PriceWise Ghana. All rights reserved.</span>
          <span>Prices update throughout the day. We may earn a commission on some links.</span>
        </div>
      </div>
    </footer>
  );
}
