import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { vendorActionSchema } from "./vendor-validation";

const respond = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
export async function vendorApi(request: Request): Promise<Response> {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return respond({ error: "Sign in required" }, 401);
  const db = createClient<Database>(
    process.env["SUPABASE_URL"] || import.meta.env.VITE_SUPABASE_URL,
    process.env["SUPABASE_PUBLISHABLE_KEY"] || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    {
      global: {
        headers: { Authorization: `Bearer ${token}` },
        fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
      },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
  const { data: identity, error: identityError } = await db.auth.getUser(token);
  if (identityError || !identity.user) return respond({ error: "Sign in required" }, 401);
  const userId = identity.user.id;
  const url = new URL(request.url);
  const check = <T>(result: { data: T; error: { message: string; code?: string } | null }): T => {
    if (result.error) throw result.error;
    return result.data;
  };
  try {
    if (request.method === "GET") {
      const mode = url.searchParams.get("mode") || "state";
      const q = (url.searchParams.get("q") || "").trim().slice(0, 160).replace(/[%_]/g, "");
      if (mode === "vendors")
        return respond(
          check(
            await db
              .from("vendors")
              .select("id,name,location,region,district,email")
              .ilike("name", `%${q}%`)
              .order("name")
              .limit(50),
          ),
        );
      if (mode === "products")
        return respond(
          check(
            await db
              .from("products")
              .select("id,name,brand,slug")
              .ilike("name", `%${q}%`)
              .order("name")
              .limit(50),
          ),
        );
      if (mode === "variants") {
        const id = url.searchParams.get("product_id");
        if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return respond({ error: "Select a product" }, 400);
        return respond(
          check(
            await db
              .from("variants")
              .select("id,product_id,sku,attributes")
              .eq("product_id", id)
              .order("sku"),
          ),
        );
      }
      if (mode === "moderation") {
        const admin = check(await db.rpc("has_role", { _user_id: userId, _role: "admin" }));
        if (!admin) return respond({ error: "Admin access required" }, 403);
        const [claims, products] = await Promise.all([
          db
            .from("vendor_claim_requests")
            .select("*,vendors(name,location,email)")
            .order("created_at", { ascending: false }),
          db
            .from("vendor_product_requests")
            .select("*,vendors(name)")
            .order("created_at", { ascending: false }),
        ]);
        return respond({ claims: check(claims), products: check(products) });
      }
      if (mode !== "state") return respond({ error: "Unknown view" }, 400);
      const memberships =
        check(
          await db
            .from("vendor_memberships")
            .select("*,vendors(*)")
            .eq("user_id", userId)
            .eq("status", "active"),
        ) ?? [];
      const vendorIds = memberships.map((membership) => membership.vendor_id);
      const [claims, productRequests] = await Promise.all([
        db
          .from("vendor_claim_requests")
          .select("*,vendors(name)")
          .eq("requester_id", userId)
          .order("created_at", { ascending: false }),
        db
          .from("vendor_product_requests")
          .select("*")
          .eq("requester_id", userId)
          .order("created_at", { ascending: false }),
      ]);
      // Existing prices become manageable through membership, never copied or reassigned.
      const readListingPage = async (offset: number) =>
        check(
          await db
            .from("prices")
            .select("*,products(name,slug),variants(sku,attributes)")
            .in("vendor_id", vendorIds)
            .order("last_updated", { ascending: false })
            .order("id")
            .range(offset, offset + 199),
        ) ?? [];
      // The Data API caps each response; read every caller-owned offer, not just its first page.
      const listings: Awaited<ReturnType<typeof readListingPage>> = [];
      if (vendorIds.length) {
        for (;;) {
          const page = await readListingPage(listings.length);
          if (!page.length) break;
          listings.push(...page);
        }
      }
      return respond({
        memberships,
        claims: check(claims),
        productRequests: check(productRequests),
        listings,
      });
    }
    if (request.method !== "POST") return respond({ error: "Method not allowed" }, 405);
    const origin = request.headers.get("origin");
    if (
      (origin && origin !== url.origin) ||
      request.headers.get("x-dealscout-vendor-request") !== "1"
    )
      return respond({ error: "Request not allowed" }, 403);
    const parsed = vendorActionSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      return respond(
        {
          error: "Please check the form fields",
          issues: parsed.error.issues.map((issue) => issue.message),
        },
        400,
      );
    const input = parsed.data;
    const profileArgs = (profile: {
      name: string;
      email: string;
      phone: string;
      location: string;
      region: string;
      district: string;
      landmark: string;
      website_url: string;
      map_url: string;
      logo_url: string;
    }) => ({
      p_name: profile.name,
      p_email: profile.email,
      p_phone: profile.phone,
      p_location: profile.location,
      p_region: profile.region,
      p_district: profile.district,
      p_landmark: profile.landmark,
      p_website_url: profile.website_url,
      p_map_url: profile.map_url,
      p_logo_url: profile.logo_url,
    });
    switch (input.action) {
      case "claim":
        return respond(
          check(
            await db.rpc("vendor_submit_claim", {
              p_vendor_id: input.vendor_id,
              p_proof_note: input.proof_note,
            }),
          ),
        );
      case "create":
        return respond({
          id: check(await db.rpc("vendor_create_profile", profileArgs(input.profile))),
        });
      case "profile":
        check(
          await db.rpc("vendor_update_profile", {
            ...profileArgs(input.profile),
            p_vendor_id: input.vendor_id,
          }),
        );
        break;
      case "offer":
        return respond({
          id: check(
            await db.rpc("vendor_save_offer", {
              p_vendor_id: input.vendor_id,
              p_product_id: input.product_id,
              // PostgREST accepts null here; generated RPC types do not express nullable UUID arguments.
              p_variant_id: input.variant_id as string,
              p_price: input.price,
              p_url: input.url,
              p_in_stock: input.in_stock,
              ...(input.id ? { p_id: input.id } : {}),
            }),
          ),
        });
      case "remove": {
        const member = check(
          await db
            .from("vendor_memberships")
            .select("id")
            .eq("user_id", userId)
            .eq("vendor_id", input.vendor_id)
            .eq("status", "active")
            .maybeSingle(),
        );
        if (!member) return respond({ error: "Not your listing" }, 403);
        const removed =
          check(
            await db
              .from("prices")
              .delete()
              .eq("id", input.id)
              .eq("vendor_id", input.vendor_id)
              .select("id"),
          ) ?? [];
        if (!removed.length) return respond({ error: "Listing not found" }, 404);
        break;
      }
      case "request-product":
        return respond({
          id: check(
            await db.rpc("vendor_request_product", {
              p_vendor_id: input.vendor_id,
              p_product_name: input.product_name,
              p_details: input.details,
              p_reference_url: input.reference_url,
            }),
          ),
        });
      case "review-claim":
        check(
          await db.rpc("vendor_review_claim", {
            p_request_id: input.request_id,
            p_approve: input.approve,
            p_note: input.note,
          }),
        );
        break;
      case "review-product":
        check(
          await db.rpc("vendor_review_product", {
            p_request_id: input.request_id,
            p_approve: input.approve,
            p_note: input.note,
          }),
        );
        break;
    }
    return respond({ ok: true });
  } catch (error) {
    const e = error as { code?: string; message?: string };
    // Only deliberate validation/authorization messages are returned, never database internals.
    const safeMessages = new Set([
      "Sign in required",
      "Confirm your account email before continuing",
      "Not your business",
      "Not your listing",
      "Admin access required",
      "Business not found",
      "Proof note is too long",
      "This business already has an active owner",
      "Business already has an owner",
      "A matching business exists. Search and claim it instead.",
      "A matching business exists. Choose a distinct business name.",
      "Enter a business name, valid email, phone and city",
      "URLs must use http or https",
      "Region, district or landmark is too long",
      "Invalid review",
      "Request is no longer pending",
      "Applicant must confirm account email first",
      "Another admin must approve your request",
      "Enter a product name and valid reference URL",
      "Listing identity cannot be changed",
      "Enter a positive price and http/https listing URL",
      "Variant must belong to selected product",
      "Select a product variant",
      "This listing already exists; edit it instead",
      "Invalid listing",
      "Listing not found",
      "Listing identity does not match this product",
    ]);
    if (["22023", "23505", "42501", "28000"].includes(e.code || ""))
      return respond(
        {
          error: safeMessages.has(e.message || "")
            ? e.message
            : "Request not allowed. Check your details and permissions.",
        },
        e.code === "42501" ? 403 : e.code === "28000" ? 401 : 400,
      );
    console.error("Vendor request failed", e.code);
    return respond({ error: "Unable to complete your request. Please try again." }, 500);
  }
}
