import { Link } from "@tanstack/react-router";

export function SiteFooter() {
  return (
    <footer className="mt-24 bg-primary text-primary-foreground">
      <div className="mx-auto max-w-[1400px] px-4 py-16 sm:px-8">
        <div className="flex flex-col gap-10 border-b border-primary-foreground/15 pb-12 md:flex-row md:items-end md:justify-between">
          <h2 className="max-w-xl text-3xl leading-[1.05] sm:text-5xl">
            Compare first.
            <br />
            <span className="text-pink">Then buy smart.</span>
          </h2>
          <a
            href="https://wa.me/?text=Compare%20prices%20across%20Ghanaian%20vendors%20on%20PriceWise%20GH"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-fit items-center gap-2 rounded-full bg-pink px-6 py-3.5 text-sm font-extrabold text-foreground transition-transform hover:-translate-y-0.5"
          >
            Share on WhatsApp
          </a>
        </div>

        <div className="grid gap-10 pt-12 sm:grid-cols-2 md:grid-cols-4">
          <div>
            <div className="flex items-center gap-1 text-lg font-extrabold tracking-tighter">
              <span className="display">PriceWise</span>
              <span className="grid h-6 w-6 place-items-center rounded-full bg-pink text-[11px] font-extrabold text-foreground">
                GH
              </span>
            </div>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-primary-foreground/70">
              Ghana&apos;s independent price-comparison service. We track vendor prices daily so you
              never overpay.
            </p>
          </div>
          <div>
            <h4 className="mb-4 text-xs font-bold uppercase tracking-[0.14em] text-primary-foreground/50">
              Browse
            </h4>
            <ul className="space-y-2.5 text-sm font-medium">
              <li><Link to="/categories" className="text-primary-foreground/80 hover:text-pink">All categories</Link></li>
              <li><Link to="/deals" className="text-primary-foreground/80 hover:text-pink">Today&apos;s deals</Link></li>
              <li><Link to="/compare" className="text-primary-foreground/80 hover:text-pink">Compare variants</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="mb-4 text-xs font-bold uppercase tracking-[0.14em] text-primary-foreground/50">
              Your account
            </h4>
            <ul className="space-y-2.5 text-sm font-medium">
              <li><Link to="/vendor" className="text-primary-foreground/80 hover:text-pink">Sell on Deal Scout</Link></li>
              <li><Link to="/alerts" className="text-primary-foreground/80 hover:text-pink">Price alerts</Link></li>
              <li><Link to="/saved-searches" className="text-primary-foreground/80 hover:text-pink">Saved searches</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="mb-4 text-xs font-bold uppercase tracking-[0.14em] text-primary-foreground/50">
              How it works
            </h4>
            <p className="text-sm leading-relaxed text-primary-foreground/70">
              We collect offers from Ghanaian vendors, verify them daily and show you the real
              lowest price — including every variant.
            </p>
          </div>
        </div>

        <div className="mt-14 flex flex-col gap-2 text-xs text-primary-foreground/50 sm:flex-row sm:items-center sm:justify-between">
          <span>&copy; {new Date().getFullYear()} PriceWise Ghana. All rights reserved.</span>
          <span>Prices update throughout the day. We may earn a commission on some links.</span>
        </div>
      </div>
    </footer>
  );
}
