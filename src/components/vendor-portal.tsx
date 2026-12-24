import { useState } from "react";
import { PesewaLoader, PesewaLoaderBlock } from "@/components/pesewa-loader";
import type { User } from "@supabase/supabase-js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Store, Plus, Package, ShieldCheck, Search, Pencil, Trash2, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { vendorFetch } from "@/lib/vendor-client";
import { useVendorAccount } from "@/hooks/use-vendor-account";
import {
  canInstantClaim,
  vendorProfileSchema,
  offerSchema,
  type VendorProfileInput,
} from "@/lib/vendor-validation";
import { formatGHS } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import type { Database } from "@/integrations/supabase/types";

type Vendor = Database["public"]["Tables"]["vendors"]["Row"];
type Membership = { id: string; vendor_id: string; role: string; vendors: Vendor | null };
type Claim = {
  id: string;
  status: string;
  review_note: string | null;
  vendors: { name: string } | null;
};
type ProductRequest = {
  id: string;
  product_name: string;
  status: string;
  review_note: string | null;
};
type Listing = {
  id: string;
  vendor_id: string;
  product_id: string;
  variant_id: string | null;
  price_ghs: number;
  product_url: string;
  in_stock: boolean;
  products: { name: string; slug: string } | null;
  variants: { sku: string; attributes: unknown } | null;
};
type PortalData = {
  memberships: Membership[];
  listings: Listing[];
  claims: Claim[];
  productRequests: ProductRequest[];
};
type Product = { id: string; name: string; brand: string; slug: string };
type Variant = { id: string; product_id: string; sku: string; attributes: unknown };
const blankProfile: VendorProfileInput = {
  name: "",
  email: "",
  phone: "",
  location: "",
  region: "",
  district: "",
  landmark: "",
  website_url: "",
  map_url: "",
  logo_url: "",
};
const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Please try again.";
const variantLabel = (attributes: unknown, sku: string) =>
  attributes && typeof attributes === "object"
    ? Object.values(attributes)
        .filter((value) => typeof value === "string")
        .join(" · ") || sku
    : sku;
function ErrorNotice({ error }: { error: unknown }) {
  return error ? (
    <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
      {errorMessage(error)}
    </p>
  ) : null;
}
function Status({ value }: { value: string }) {
  return (
    <span className="rounded-full bg-secondary px-3 py-1 text-xs font-bold capitalize">
      {value === "pending" ? "Pending review" : value}
    </span>
  );
}

export function VendorPortal() {
  const { user, ready, refreshAccount } = useVendorAccount();
  const cache = useQueryClient();
  async function signOut() {
    await cache.cancelQueries({ queryKey: ["vendor"] });
    cache.removeQueries({ queryKey: ["vendor"] });
    await supabase.auth.signOut();
  }
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-bold text-muted-foreground">
            <Store className="h-4 w-4" /> VENDOR PORTAL
          </p>
          <h1 className="text-4xl font-bold tracking-tight">Sell on Every Pesewa</h1>
          <p className="mt-3 max-w-xl text-muted-foreground">
            Put your business on the map. Manage your offers and help shoppers across Ghana find
            you.
          </p>
        </div>
        {user && (
          <Button variant="outline" onClick={signOut}>
            <LogOut className="mr-2 h-4 w-4" /> Sign out
          </Button>
        )}
      </div>
      {!ready ? (
        <Card className="p-6">
          <PesewaLoader inline size={44} label="Loading your account…" />
        </Card>
      ) : user ? (
        <VendorWorkspace key={user.id} user={user} refreshAccount={refreshAccount} />
      ) : (
        <VendorAuth />
      )}
    </div>
  );
}
function VendorAuth() {
  const [signup, setSignup] = useState(false);
  const [message, setMessage] = useState("");
  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const email = String(form.get("email") || "").trim();
      const password = String(form.get("password") || "");
      const result = signup
        ? await supabase.auth.signUp({
            email,
            password,
            options: { emailRedirectTo: `${window.location.origin}/vendor` },
          })
        : await supabase.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      if (signup && !result.data.session)
        setMessage(
          "Check your email to confirm your account. Then return to the vendor portal and sign in.",
        );
    },
  });
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Card className="p-7">
        <h2 className="text-2xl font-bold">{signup ? "Create your account" : "Welcome back"}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Already an Every Pesewa customer? Use the same email and password.
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setMessage("");
            mutation.mutate(new FormData(event.currentTarget));
          }}
          className="mt-6 space-y-4"
        >
          <div>
            <Label htmlFor="vendor-email">Account email</Label>
            <Input
              id="vendor-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              className="mt-2"
            />
          </div>
          <div>
            <Label htmlFor="vendor-password">Password</Label>
            <Input
              id="vendor-password"
              name="password"
              type="password"
              minLength={6}
              autoComplete={signup ? "new-password" : "current-password"}
              required
              className="mt-2"
            />
          </div>
          <ErrorNotice error={mutation.error} />
          {message && (
            <p role="status" className="text-sm">
              {message}
            </p>
          )}
          <Button disabled={mutation.isPending} type="submit" className="w-full">
            {mutation.isPending ? "Working…" : signup ? "Create account" : "Sign in"}
          </Button>
        </form>
        <Button
          variant="link"
          className="mt-3 px-0"
          onClick={() => {
            setSignup(!signup);
            mutation.reset();
            setMessage("");
          }}
        >
          {signup ? "Already have an account? Sign in" : "New here? Create an account"}
        </Button>
      </Card>
      <Card className="bg-secondary p-7">
        <ShieldCheck className="h-9 w-9" />
        <h2 className="mt-5 text-2xl font-bold">Your business. Your offers.</h2>
        <ul className="mt-5 space-y-4 text-sm">
          <li>Claim an existing business or register a new one.</li>
          <li>Verified email matching or admin review keeps ownership safe.</li>
          <li>All existing offers stay with the business, including their price history.</li>
        </ul>
      </Card>
    </div>
  );
}
function VendorWorkspace({
  user,
  refreshAccount,
}: {
  user: User;
  refreshAccount: () => Promise<void>;
}) {
  const cache = useQueryClient();
  const [dialog, setDialog] = useState<
    "claim" | "register" | "profile" | "listing" | "request" | null
  >(null);
  const [selectedId, setSelectedId] = useState("");
  const [editing, setEditing] = useState<Listing | null>(null);
  const confirmation = useMutation({
    mutationFn: async () => {
      if (!user.email) throw new Error("Your account needs an email address.");
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: user.email,
        options: { emailRedirectTo: `${window.location.origin}/vendor` },
      });
      if (error) throw error;
    },
    onSuccess: () => toast.success("Confirmation email sent. Check your inbox."),
  });
  const accountRefresh = useMutation({ mutationFn: refreshAccount });
  const data = useQuery({
    queryKey: ["vendor", user.id, "state"],
    queryFn: () => vendorFetch<PortalData>(),
  });
  const refresh = async () => {
    await cache.invalidateQueries({ queryKey: ["vendor", user.id] });
  };
  const remove = useMutation({
    mutationFn: (listing: Listing) =>
      vendorFetch("", { action: "remove", id: listing.id, vendor_id: listing.vendor_id }),
    onSuccess: async () => {
      toast.success("Listing removed");
      await refresh();
    },
  });
  if (data.isPending)
    return (
      <Card className="p-6">
        <PesewaLoader inline size={44} label="Loading your businesses and offers…" />
      </Card>
    );
  if (data.isError)
    return (
      <Card className="space-y-3 p-6">
        <ErrorNotice error={data.error} />
        <Button onClick={() => data.refetch()}>Try again</Button>
      </Card>
    );
  const memberships = data.data.memberships;
  const membership = memberships.find((row) => row.vendor_id === selectedId) || memberships[0];
  const vendor = membership?.vendors;
  const listings = data.data.listings.filter(
    (listing) => listing.vendor_id === membership?.vendor_id,
  );
  const close = async () => {
    setDialog(null);
    setEditing(null);
    await refresh();
  };
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">Signed in as {user.email}</p>
      {!user.email_confirmed_at && (
        <Card className="space-y-3 p-4">
          <p role="status">
            Confirm your account email before registering a business or activating ownership.
            Unmatched claims can be submitted for review.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={confirmation.isPending}
              onClick={() => confirmation.mutate()}
            >
              Resend confirmation email
            </Button>
            <Button
              variant="outline"
              disabled={accountRefresh.isPending}
              onClick={() => accountRefresh.mutate()}
            >
              I’ve confirmed my email
            </Button>
          </div>
          <ErrorNotice error={confirmation.error || accountRefresh.error} />
        </Card>
      )}
      {!vendor ? (
        <div className="grid gap-5 sm:grid-cols-2">
          <Card className="p-6">
            <Store className="h-7 w-7" />
            <h2 className="mt-4 text-xl font-bold">Find your business</h2>
            <p className="my-3 text-sm text-muted-foreground">
              Already listed? Claim the exact business profile to manage all its existing offers.
            </p>
            <Button onClick={() => setDialog("claim")}>Claim an existing vendor</Button>
          </Card>
          <Card className="p-6">
            <Plus className="h-7 w-7" />
            <h2 className="mt-4 text-xl font-bold">New to Every Pesewa?</h2>
            <p className="my-3 text-sm text-muted-foreground">
              Register your business after checking that it isn’t already in our directory.
            </p>
            <Button variant="outline" onClick={() => setDialog("register")}>
              Register a new vendor
            </Button>
          </Card>
        </div>
      ) : (
        <>
          {memberships.length > 1 && (
            <div>
              <Label htmlFor="active-business">Your business</Label>
              <select
                id="active-business"
                className="mt-2 w-full rounded-lg border bg-card p-3"
                value={membership?.vendor_id}
                onChange={(event) => setSelectedId(event.target.value)}
              >
                {memberships.map((row) => (
                  <option key={row.id} value={row.vendor_id}>
                    {row.vendors?.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <Card className="p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase text-muted-foreground">
                  Active {membership?.role}
                </p>
                <h2 className="mt-1 text-2xl font-bold">{vendor.name}</h2>
              </div>
              {membership?.role === "owner" && (
                <Button variant="outline" onClick={() => setDialog("profile")}>
                  <Pencil className="mr-2 h-4 w-4" /> Edit business profile
                </Button>
              )}
            </div>
            <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-3">
              {[
                ["Business email", vendor.email],
                ["Phone", vendor.phone],
                ["City / Location", vendor.location],
                ["Region", vendor.region],
                ["District", vendor.district],
                ["Closest landmark", vendor.landmark],
                ["Website", vendor.website_url],
                ["Map URL", vendor.map_url],
                ["Logo URL", vendor.logo_url],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="mt-1 break-words font-medium">{value || "Not provided"}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card className="p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold">Your listings ({listings.length})</h2>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => setDialog("request")}>
                  Request a product
                </Button>
                <Button
                  onClick={() => {
                    setEditing(null);
                    setDialog("listing");
                  }}
                >
                  <Plus className="mr-2 h-4 w-4" /> Add listing
                </Button>
              </div>
            </div>
            <ErrorNotice error={remove.error} />
            {!listings.length ? (
              <div className="rounded-xl bg-secondary p-8 text-center">
                <Package className="mx-auto h-8 w-8" />
                <p className="mt-3 font-bold">No listings yet</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  Choose a catalogue product and variant to add your first offer.
                </p>
              </div>
            ) : (
              <ul className="divide-y">
                {listings.map((listing) => (
                  <li
                    key={listing.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-5"
                  >
                    <div className="min-w-0">
                      <h3 className="font-bold">
                        {listing.products?.name || "Product unavailable"}
                      </h3>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {listing.variants
                          ? variantLabel(listing.variants.attributes, listing.variants.sku)
                          : "Standard product"}{" "}
                        · {listing.in_stock ? "In stock" : "Out of stock"}
                      </p>
                      <p className="mt-2 font-bold">{formatGHS(Number(listing.price_ghs))}</p>
                      <p className="mt-1 max-w-lg break-all text-xs text-muted-foreground">
                        {listing.product_url}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        aria-label={`Edit ${listing.products?.name || "listing"}`}
                        onClick={() => {
                          setEditing(listing);
                          setDialog("listing");
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="outline"
                        disabled={remove.isPending}
                        aria-label={`Remove ${listing.products?.name || "listing"}`}
                        onClick={() => {
                          if (confirm("Remove this listing? Existing price history will be kept."))
                            remove.mutate(listing);
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <div className="flex flex-wrap gap-3">
            <Button variant="link" onClick={() => setDialog("claim")}>
              Claim another business
            </Button>
            <Button variant="link" onClick={() => setDialog("register")}>
              Register another business
            </Button>
          </div>
        </>
      )}
      {!!data.data.claims.length && (
        <Card className="p-6">
          <h2 className="mb-4 text-xl font-bold">Ownership requests</h2>
          <ul className="space-y-4">
            {data.data.claims.map((claim) => (
              <li key={claim.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>{claim.vendors?.name || "Business"}</strong>
                  <Status value={claim.status} />
                </div>
                {claim.review_note && (
                  <p className="mt-2 text-sm text-muted-foreground">{claim.review_note}</p>
                )}
                {claim.status === "rejected" && (
                  <Button variant="link" className="px-0" onClick={() => setDialog("claim")}>
                    Submit a new ownership claim
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <Button variant="link" className="mt-3 px-0" onClick={refresh}>
            Refresh status
          </Button>
        </Card>
      )}
      {!!data.data.productRequests.length && (
        <Card className="p-6">
          <h2 className="mb-4 text-xl font-bold">Product requests</h2>
          <ul className="space-y-4">
            {data.data.productRequests.map((request) => (
              <li key={request.id}>
                <div className="flex flex-wrap justify-between gap-2">
                  <strong>{request.product_name}</strong>
                  <Status value={request.status} />
                </div>
                {request.review_note && (
                  <p className="mt-2 text-sm text-muted-foreground">{request.review_note}</p>
                )}
              </li>
            ))}
          </ul>
          <Button variant="link" className="mt-3 px-0" onClick={refresh}>
            Refresh product request status
          </Button>
        </Card>
      )}
      <Dialog
        open={!!dialog}
        onOpenChange={(open) => {
          if (!open) {
            setDialog(null);
            setEditing(null);
          }
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {dialog === "claim"
                ? "Claim your business"
                : dialog === "register"
                  ? "Register a new vendor"
                  : dialog === "profile"
                    ? "Edit business profile"
                    : dialog === "request"
                      ? "Request a catalogue product"
                      : editing
                        ? "Edit listing"
                        : "Add a listing"}
            </DialogTitle>
            <DialogDescription>
              {dialog === "claim"
                ? "Select the exact matching business. Ownership is verified before access is granted."
                : "Your account and other businesses remain unchanged."}
            </DialogDescription>
          </DialogHeader>
          {dialog === "claim" && <ClaimForm user={user} onSuccess={close} />}
          {(dialog === "register" || dialog === "profile") && (
            <ProfileForm
              user={user}
              vendor={dialog === "profile" ? vendor : undefined}
              onSuccess={close}
              onClaim={() => setDialog("claim")}
            />
          )}
          {dialog === "listing" && vendor && (
            <ListingForm
              vendorId={vendor.id}
              editing={editing}
              onSuccess={close}
              onRequest={() => setDialog("request")}
            />
          )}
          {dialog === "request" && vendor && (
            <ProductRequestForm vendorId={vendor.id} onSuccess={close} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
function ClaimForm({ user, onSuccess }: { user: User; onSuccess: () => Promise<void> }) {
  const [q, setQ] = useState("");
  const [chosen, setChosen] = useState<Vendor | null>(null);
  const [proof, setProof] = useState("");
  const results = useQuery({
    queryKey: ["vendor", user.id, "directory", q],
    queryFn: () => vendorFetch<Vendor[]>(`?mode=vendors&q=${encodeURIComponent(q)}`),
  });
  const mutation = useMutation({
    mutationFn: () =>
      vendorFetch<{ status: string }>("", {
        action: "claim",
        vendor_id: chosen?.id,
        proof_note: proof,
      }),
    onSuccess: async (result) => {
      toast.success(
        result.status === "approved"
          ? "Ownership verified. Your listings are ready."
          : "Claim submitted for admin review.",
      );
      await onSuccess();
    },
  });
  const likelyInstant =
    chosen && canInstantClaim(!!user.email_confirmed_at, user.email, chosen.email, false);
  return (
    <div className="space-y-4">
      <Label htmlFor="business-search">Search existing businesses</Label>
      <Input
        id="business-search"
        value={q}
        onChange={(event) => {
          setQ(event.target.value);
          setChosen(null);
        }}
        placeholder="Business name"
      />
      <ErrorNotice error={results.error} />
      {results.isPending ? (
        <PesewaLoader inline size={36} label="Loading businesses…" />
      ) : !results.data?.length ? (
        <p>No matching businesses. Try another name or register a new vendor.</p>
      ) : (
        <div className="max-h-64 overflow-y-auto rounded-lg border">
          {results.data.map((vendor) => (
            <button
              type="button"
              key={vendor.id}
              aria-pressed={chosen?.id === vendor.id}
              onClick={() => setChosen(vendor)}
              className={`block w-full border-b p-3 text-left last:border-b-0 ${chosen?.id === vendor.id ? "bg-secondary" : "hover:bg-secondary/50"}`}
            >
              <strong>{vendor.name}</strong>
              <span className="mt-1 block text-sm text-muted-foreground">
                {vendor.location} {vendor.region && `· ${vendor.region}`}
              </span>
            </button>
          ))}
        </div>
      )}
      {chosen && (
        <>
          <p className="text-sm">
            {likelyInstant
              ? "Your confirmed account email matches this business. Ownership will be verified if it is still unclaimed."
              : "This claim requires admin review. Share information explaining your connection to the business."}
          </p>
          <Label htmlFor="claim-proof">Ownership information (private)</Label>
          <textarea
            id="claim-proof"
            value={proof}
            onChange={(event) => setProof(event.target.value)}
            maxLength={4000}
            className="min-h-24 w-full rounded-lg border bg-card p-3"
            placeholder="Your role, business contact details, or how an admin can verify ownership"
          />
        </>
      )}
      <ErrorNotice error={mutation.error} />
      <Button disabled={!chosen || mutation.isPending} onClick={() => mutation.mutate()}>
        {mutation.isPending ? "Submitting…" : "Submit ownership claim"}
      </Button>
    </div>
  );
}
function ProfileForm({
  user,
  vendor,
  onSuccess,
  onClaim,
}: {
  user: User;
  vendor?: Vendor | null;
  onSuccess: () => Promise<void>;
  onClaim: () => void;
}) {
  const initial = { ...blankProfile, email: user.email || "" };
  if (vendor)
    for (const key of Object.keys(blankProfile) as Array<keyof VendorProfileInput>)
      initial[key] = vendor[key] || "";
  const [profile, setProfile] = useState(initial);
  const [localError, setLocalError] = useState<Error | null>(null);
  const duplicates = useQuery({
    queryKey: ["vendor", user.id, "duplicates", profile.name],
    queryFn: () =>
      vendorFetch<Vendor[]>(`?mode=vendors&q=${encodeURIComponent(profile.name.trim())}`),
    enabled: !vendor && profile.name.trim().length >= 3,
  });
  const mutation = useMutation({
    mutationFn: (values: VendorProfileInput) =>
      vendorFetch("", {
        action: vendor ? "profile" : "create",
        ...(vendor ? { vendor_id: vendor.id } : {}),
        profile: values,
      }),
    onSuccess: async () => {
      toast.success(
        vendor ? "Business profile updated" : "Business registered. You can now add listings.",
      );
      await onSuccess();
    },
  });
  const fields: Array<[keyof VendorProfileInput, string, string]> = [
    ["name", "Business name", "text"],
    ["email", "Business email", "email"],
    ["phone", "Phone", "tel"],
    ["location", "City / Location", "text"],
    ["region", "Region", "text"],
    ["district", "District", "text"],
    ["landmark", "Closest landmark", "text"],
    ["website_url", "Website URL", "url"],
    ["map_url", "Map URL", "url"],
    ["logo_url", "Logo URL (optional)", "url"],
  ];
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = vendorProfileSchema.safeParse(profile);
        if (!parsed.success) {
          setLocalError(new Error(parsed.error.issues[0]?.message || "Check the form"));
          return;
        }
        setLocalError(null);
        mutation.mutate(parsed.data);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map(([key, label, type]) => (
          <div key={key}>
            <Label htmlFor={`business-${key}`}>{label}</Label>
            <Input
              id={`business-${key}`}
              type={type}
              required={["name", "email", "phone", "location"].includes(key)}
              value={profile[key]}
              onChange={(event) => setProfile({ ...profile, [key]: event.target.value })}
              className="mt-2"
            />
          </div>
        ))}
      </div>
      {!vendor && (
        <>
          <p className="text-sm text-muted-foreground">
            Account identity: {user.email}. Your account email must be confirmed before
            registration.
          </p>
          {duplicates.isFetching && <p role="status">Checking for existing businesses…</p>}
          <ErrorNotice error={duplicates.error} />
          {!!duplicates.data?.length && (
            <div className="rounded-lg bg-secondary p-4 text-sm">
              <strong>Possible existing businesses</strong>
              <p className="my-2">
                If one is yours, claim the existing business instead of registering it again.
              </p>
              <Button type="button" variant="outline" onClick={onClaim}>
                Claim an existing vendor
              </Button>
              <ul>
                {duplicates.data.map((row) => (
                  <li key={row.id}>
                    {row.name} · {row.location}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      <ErrorNotice error={localError || mutation.error} />
      <Button type="submit" disabled={mutation.isPending || !user.email_confirmed_at}>
        {mutation.isPending
          ? "Saving…"
          : vendor
            ? "Save business profile"
            : "Create business profile"}
      </Button>
    </form>
  );
}
function ListingForm({
  vendorId,
  editing,
  onSuccess,
  onRequest,
}: {
  vendorId: string;
  editing: Listing | null;
  onSuccess: () => Promise<void>;
  onRequest: () => void;
}) {
  const [q, setQ] = useState("");
  const [productId, setProductId] = useState(editing?.product_id || "");
  const [variantId, setVariantId] = useState(editing?.variant_id || "");
  const [price, setPrice] = useState(editing ? String(editing.price_ghs) : "");
  const [url, setUrl] = useState(editing?.product_url || "");
  const [stock, setStock] = useState(editing?.in_stock ?? true);
  const [localError, setLocalError] = useState<Error | null>(null);
  const products = useQuery({
    queryKey: ["vendor", vendorId, "catalog", q],
    queryFn: () => vendorFetch<Product[]>(`?mode=products&q=${encodeURIComponent(q)}`),
    enabled: !editing,
  });
  const variants = useQuery({
    queryKey: ["vendor", vendorId, "variants", productId],
    queryFn: () => vendorFetch<Variant[]>(`?mode=variants&product_id=${productId}`),
    enabled: !!productId && !editing,
  });
  const mutation = useMutation({
    mutationFn: (input: unknown) => vendorFetch("", input),
    onSuccess: async () => {
      toast.success("Listing saved");
      await onSuccess();
    },
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = offerSchema.safeParse({
          vendor_id: vendorId,
          product_id: productId,
          variant_id: variantId || null,
          price: Number(price),
          url,
          in_stock: stock,
          ...(editing ? { id: editing.id } : {}),
        });
        if (!parsed.success) {
          setLocalError(new Error(parsed.error.issues[0]?.message || "Check listing details"));
          return;
        }
        if (!editing && (variants.data?.length || 0) > 0 && !variantId) {
          setLocalError(new Error("Select a real product variant"));
          return;
        }
        setLocalError(null);
        mutation.mutate({ action: "offer", ...parsed.data });
      }}
    >
      {editing ? (
        <p className="font-bold">
          {editing.products?.name} ·{" "}
          {editing.variants
            ? variantLabel(editing.variants.attributes, editing.variants.sku)
            : "Standard product"}
        </p>
      ) : (
        <>
          <Label htmlFor="catalog-search">Search catalogue products</Label>
          <Input
            id="catalog-search"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Product name"
          />
          <ErrorNotice error={products.error} />
          <Label htmlFor="listing-product">Product</Label>
          <select
            id="listing-product"
            className="w-full rounded-lg border bg-card p-3"
            required
            value={productId}
            onChange={(event) => {
              setProductId(event.target.value);
              setVariantId("");
            }}
          >
            <option value="">
              {products.isPending ? "Loading products…" : "Select a product"}
            </option>
            {products.data?.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name} · {product.brand}
              </option>
            ))}
          </select>
          {products.data?.length === 0 && (
            <div className="space-y-2 text-sm">
              <p>No products found. Request the product for admin review.</p>
              <Button type="button" variant="outline" onClick={onRequest}>
                Request a product
              </Button>
            </div>
          )}
        </>
      )}
      {!!productId && !editing && (
        <>
          <ErrorNotice error={variants.error} />
          {variants.isPending ? (
            <PesewaLoader inline size={36} label="Loading variants…" />
          ) : !editing && !!variants.data?.length ? (
            <div>
              <Label htmlFor="listing-variant">Variant offered</Label>
              <select
                id="listing-variant"
                required
                className="mt-2 w-full rounded-lg border bg-card p-3"
                value={variantId}
                onChange={(event) => setVariantId(event.target.value)}
              >
                <option value="">Select a variant</option>
                {variants.data.map((variant) => (
                  <option key={variant.id} value={variant.id}>
                    {variantLabel(variant.attributes, variant.sku)}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            !variants.data?.length && (
              <p className="text-sm text-muted-foreground">
                This product has no variants. Your offer will use the standard product.
              </p>
            )
          )}
        </>
      )}
      <div>
        <Label htmlFor="listing-price">Price (GHS)</Label>
        <Input
          id="listing-price"
          type="number"
          required
          min="0.01"
          step="any"
          value={price}
          onChange={(event) => setPrice(event.target.value)}
          className="mt-2"
        />
      </div>
      <div>
        <Label htmlFor="listing-url">Direct product URL</Label>
        <Input
          id="listing-url"
          type="url"
          required
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          className="mt-2"
        />
      </div>
      <label className="flex items-center gap-3 text-sm" htmlFor="listing-stock">
        <input
          id="listing-stock"
          type="checkbox"
          checked={stock}
          onChange={(event) => setStock(event.target.checked)}
        />{" "}
        In stock
      </label>
      <ErrorNotice error={localError || mutation.error} />
      <Button
        type="submit"
        disabled={
          mutation.isPending || !productId || (!editing && (variants.isPending || variants.isError))
        }
      >
        {mutation.isPending ? "Saving…" : "Save listing"}
      </Button>
    </form>
  );
}
function ProductRequestForm({
  vendorId,
  onSuccess,
}: {
  vendorId: string;
  onSuccess: () => Promise<void>;
}) {
  const mutation = useMutation({
    mutationFn: (form: FormData) =>
      vendorFetch("", {
        action: "request-product",
        vendor_id: vendorId,
        product_name: String(form.get("name") || ""),
        details: String(form.get("details") || ""),
        reference_url: String(form.get("url") || ""),
      }),
    onSuccess: async () => {
      toast.success("Product request submitted for admin review");
      await onSuccess();
    },
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate(new FormData(event.currentTarget));
      }}
    >
      <p className="text-sm text-muted-foreground">
        Admins review and add catalogue products. This request does not create a product or listing.
      </p>
      <div>
        <Label htmlFor="request-name">Product name</Label>
        <Input
          id="request-name"
          name="name"
          required
          minLength={2}
          maxLength={200}
          className="mt-2"
        />
      </div>
      <div>
        <Label htmlFor="request-details">Brand, model and variants needed</Label>
        <textarea
          id="request-details"
          name="details"
          maxLength={4000}
          className="mt-2 min-h-24 w-full rounded-lg border bg-card p-3"
        />
      </div>
      <div>
        <Label htmlFor="request-url">Reference URL (optional)</Label>
        <Input id="request-url" name="url" type="url" className="mt-2" />
      </div>
      <ErrorNotice error={mutation.error} />
      <Button type="submit" disabled={mutation.isPending}>
        {mutation.isPending ? "Submitting…" : "Submit product request"}
      </Button>
    </form>
  );
}
