import { Link } from "@tanstack/react-router";

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-border bg-surface/40">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
          <div>
            <h3 className="mb-3 text-sm font-semibold">PriceWise GH</h3>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Ghana&apos;s independent price-intelligence platform. Compare. Save. Buy smart.
            </p>
          </div>
          <div>
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Browse
            </h4>
            <ul className="space-y-2 text-sm">
              <li><Link to="/category/$slug" params={{ slug: "phones" }} className="text-muted-foreground hover:text-foreground">Phones</Link></li>
              <li><Link to="/category/$slug" params={{ slug: "tvs" }} className="text-muted-foreground hover:text-foreground">TVs</Link></li>
              <li><Link to="/category/$slug" params={{ slug: "laptops" }} className="text-muted-foreground hover:text-foreground">Laptops</Link></li>
              <li><Link to="/deals" className="text-muted-foreground hover:text-foreground">Today&apos;s Deals</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Account
            </h4>
            <ul className="space-y-2 text-sm">
              <li><Link to="/alerts" className="text-muted-foreground hover:text-foreground">Price alerts</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Share
            </h4>
            <a
              href="https://wa.me/?text=Compare%20prices%20across%20Ghanaian%20vendors%20on%20PriceWise%20GH"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              Share on WhatsApp
            </a>
          </div>
        </div>
        <div className="mt-8 border-t border-border pt-6 text-xs text-muted-foreground">
          &copy; {new Date().getFullYear()} PriceWise Ghana. Prices update throughout the day.
        </div>
      </div>
    </footer>
  );
}
