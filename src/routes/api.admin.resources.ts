// REST: /api/admin/resources
// Consolidated admin CRUD endpoint. All requests require Bearer JWT and admin role.
//
// GET  ?resource=products|vendors|prices|history|clicks|users|settings&q=&limit=&offset=&...filters
// POST { resource, action: "create"|"update"|"delete"|"bulk_prices"|"set_role"|"unset_role"|"update_settings", payload }
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  guardAdmin,
  jsonResponse,
  requireAdmin,
  withCsrfToken,
  supabaseAdmin,
} from "@/lib/admin-auth.server";

const axisSchema = z.object({
  slug: z.string().min(1).max(40).regex(/^[a-z0-9_-]+$/),
  name: z.string().min(1).max(60),
  values: z.array(z.string().min(1).max(80)).min(1).max(50),
});
const productSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().min(1),
  name: z.string().min(1),
  brand: z.string().min(1),
  category: z.string().min(1).max(80),
  categories: z.array(z.string().min(1).max(80)).optional(),
  image_url: z.string().url().nullable().optional(),
  description: z.string().nullable().optional(),
  specs: z.record(z.string(), z.unknown()).optional(),
  attribute_axes: z.array(axisSchema).optional(),
});

const variantSchema = z.object({
  id: z.string().uuid().optional(),
  product_id: z.string().uuid(),
  sku: z.string().min(1).max(200).optional(),
  attributes: z.record(z.string().max(40), z.string().max(80)).default({}),
  image_url: z.string().url().nullable().optional(),
  is_default: z.boolean().optional(),
});
const vendorSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().min(1),
  name: z.string().min(1),
  location: z.string().min(1),
  region: z.string().max(100).nullable().optional(),
  district: z.string().max(100).nullable().optional(),
  landmark: z.string().max(300).nullable().optional(),
  phone: z.string().max(40).nullable().optional(),
  email: z.string().email().max(200).nullable().optional().or(z.literal("").transform(() => null)),
  map_url: z.string().url().max(2000).nullable().optional().or(z.literal("").transform(() => null)),
  logo_url: z.string().url().nullable().optional(),
  trust_score: z.number().int().min(0).max(100).default(70),
  affiliate_tag: z.string().nullable().optional(),
});
const regionSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1).max(100),
  slug: z.string().min(1).max(120).optional(),
});
const districtSchema = regionSchema;
const citySchema = regionSchema;

const priceSchema = z.object({
  id: z.string().uuid().optional(),
  product_id: z.string().uuid(),
  vendor_id: z.string().uuid(),
  variant_id: z.string().uuid().nullable().optional(),
  price_ghs: z.number().positive(),
  product_url: z.string().url(),
  in_stock: z.boolean().default(true),
});
const historySchema = z.object({
  product_id: z.string().uuid(),
  vendor_id: z.string().uuid(),
  price_ghs: z.number().positive(),
  recorded_at: z.string().datetime().optional(),
});
const settingsSchema = z.object({
  trending_count: z.number().int().min(1).max(50).optional(),
  site_tagline: z.string().min(1).max(200).optional(),
  footer_links: z.array(z.object({ label: z.string(), href: z.string() })).optional(),
  featured_categories: z.array(z.string()).optional(),
});

const brandSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1).max(100),
  slug: z.string().min(1).max(120).optional(),
});

const categorySchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1).max(80),
  slug: z.string().min(1).max(120).optional(),
  sort_order: z.number().int().min(0).max(10000).optional(),
  parent_id: z.string().uuid().nullable().optional(),
});

const attributeAxisSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1).max(80),
  slug: z.string().min(1).max(80).optional(),
  default_values: z.array(z.string().min(1).max(80)).max(200).optional(),
});

const scrapeTargetSchema = z.object({
  id: z.string().uuid().optional(),
  product_id: z.string().uuid(),
  vendor_id: z.string().uuid(),
  variant_id: z.string().uuid().nullable().optional(),
  product_url: z.string().url().max(2000),
  price_selector: z.string().max(500).nullable().optional(),
  stock_selector: z.string().max(500).nullable().optional(),
  engine: z.enum(["auto", "firecrawl", "fetch"]).default("auto"),
  enabled: z.boolean().default(true),
});

const actionSchema = z.union([
  z.object({ resource: z.literal("products"), action: z.literal("create"), payload: productSchema }),
  z.object({ resource: z.literal("products"), action: z.literal("update"), payload: productSchema.extend({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("products"), action: z.literal("delete"), payload: z.object({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("vendors"), action: z.literal("create"), payload: vendorSchema }),
  z.object({ resource: z.literal("vendors"), action: z.literal("update"), payload: vendorSchema.extend({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("vendors"), action: z.literal("delete"), payload: z.object({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("prices"), action: z.literal("create"), payload: priceSchema }),
  z.object({ resource: z.literal("prices"), action: z.literal("update"), payload: priceSchema.extend({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("prices"), action: z.literal("delete"), payload: z.object({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("prices"), action: z.literal("bulk"), payload: z.object({ rows: z.array(priceSchema) }) }),
  z.object({ resource: z.literal("history"), action: z.literal("create"), payload: historySchema }),
  z.object({ resource: z.literal("history"), action: z.literal("delete"), payload: z.object({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("users"), action: z.literal("set_role"), payload: z.object({ user_id: z.string().uuid(), role: z.enum(["admin", "user"]) }) }),
  z.object({ resource: z.literal("users"), action: z.literal("unset_role"), payload: z.object({ user_id: z.string().uuid(), role: z.enum(["admin", "user"]) }) }),
  z.object({ resource: z.literal("settings"), action: z.literal("update"), payload: settingsSchema }),
  z.object({ resource: z.literal("scrape_targets"), action: z.literal("create"), payload: scrapeTargetSchema }),
  z.object({ resource: z.literal("scrape_targets"), action: z.literal("update"), payload: scrapeTargetSchema.extend({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("scrape_targets"), action: z.literal("delete"), payload: z.object({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("brands"), action: z.literal("create"), payload: brandSchema }),
  z.object({ resource: z.literal("brands"), action: z.literal("update"), payload: brandSchema.extend({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("brands"), action: z.literal("delete"), payload: z.object({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("categories"), action: z.literal("create"), payload: categorySchema }),
  z.object({ resource: z.literal("categories"), action: z.literal("update"), payload: categorySchema.extend({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("categories"), action: z.literal("delete"), payload: z.object({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("regions"), action: z.literal("create"), payload: regionSchema }),
  z.object({ resource: z.literal("regions"), action: z.literal("update"), payload: regionSchema.extend({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("regions"), action: z.literal("delete"), payload: z.object({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("districts"), action: z.literal("create"), payload: districtSchema }),
  z.object({ resource: z.literal("districts"), action: z.literal("update"), payload: districtSchema.extend({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("districts"), action: z.literal("delete"), payload: z.object({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("cities"), action: z.literal("create"), payload: citySchema }),
  z.object({ resource: z.literal("cities"), action: z.literal("update"), payload: citySchema.extend({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("cities"), action: z.literal("delete"), payload: z.object({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("variants"), action: z.literal("create"), payload: variantSchema }),
  z.object({ resource: z.literal("variants"), action: z.literal("update"), payload: variantSchema.extend({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("variants"), action: z.literal("delete"), payload: z.object({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("variants"), action: z.literal("regenerate"), payload: z.object({ product_id: z.string().uuid() }) }),
  z.object({ resource: z.literal("attribute_axes"), action: z.literal("create"), payload: attributeAxisSchema }),
  z.object({ resource: z.literal("attribute_axes"), action: z.literal("update"), payload: attributeAxisSchema.extend({ id: z.string().uuid() }) }),
  z.object({ resource: z.literal("attribute_axes"), action: z.literal("delete"), payload: z.object({ id: z.string().uuid() }) }),
]);

function slugify(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function stableKey(obj: Record<string, string>): string {
  return Object.keys(obj).sort().map((k) => `${k}=${obj[k]}`).join("|");
}


export const Route = createFileRoute("/api/admin/resources")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await requireAdmin(request);
        if (!auth.ok) return auth.response;
        const inner = async (): Promise<Response> => {

        const url = new URL(request.url);
        const resource = url.searchParams.get("resource");
        const q = url.searchParams.get("q")?.trim() ?? "";
        const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") ?? 100)));
        const offset = Math.max(0, Number(url.searchParams.get("offset") ?? 0));

        const sb = supabaseAdmin;

        if (resource === "products") {
          let query = sb.from("products").select("*", { count: "exact" }).order("created_at", { ascending: false });
          if (q) query = query.or(`name.ilike.%${q}%,brand.ilike.%${q}%,slug.ilike.%${q}%`);
          const { data, count, error } = await query.range(offset, offset + limit - 1);
          if (error) return jsonResponse({ error: error.message }, 500);
          return jsonResponse({ rows: data ?? [], total: count ?? 0 });
        }

        if (resource === "vendors") {
          let query = sb.from("vendors").select("*", { count: "exact" }).order("name");
          if (q) query = query.or(`name.ilike.%${q}%,slug.ilike.%${q}%,location.ilike.%${q}%`);
          const { data, count, error } = await query.range(offset, offset + limit - 1);
          if (error) return jsonResponse({ error: error.message }, 500);
          return jsonResponse({ rows: data ?? [], total: count ?? 0 });
        }

        if (resource === "prices") {
          const productId = url.searchParams.get("product_id");
          const vendorId = url.searchParams.get("vendor_id");
          const stockOnly = url.searchParams.get("in_stock");
          const stale = url.searchParams.get("stale"); // "1" => >7d
          let query = sb.from("prices")
            .select("*, products(name, slug), vendors(name, slug)", { count: "exact" })
            .order("last_updated", { ascending: false });
          if (productId) query = query.eq("product_id", productId);
          if (vendorId) query = query.eq("vendor_id", vendorId);
          if (stockOnly === "true") query = query.eq("in_stock", true);
          if (stockOnly === "false") query = query.eq("in_stock", false);
          if (stale === "1") {
            const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
            query = query.lt("last_updated", since);
          }
          const { data, count, error } = await query.range(offset, offset + limit - 1);
          if (error) return jsonResponse({ error: error.message }, 500);
          return jsonResponse({ rows: data ?? [], total: count ?? 0 });
        }

        if (resource === "history") {
          const productId = url.searchParams.get("product_id");
          let query = sb.from("price_history")
            .select("*, products(name, slug), vendors(name, slug)", { count: "exact" })
            .order("recorded_at", { ascending: false });
          if (productId) query = query.eq("product_id", productId);
          const { data, count, error } = await query.range(offset, offset + limit - 1);
          if (error) return jsonResponse({ error: error.message }, 500);
          return jsonResponse({ rows: data ?? [], total: count ?? 0 });
        }

        if (resource === "clicks") {
          const productId = url.searchParams.get("product_id");
          const vendorId = url.searchParams.get("vendor_id");
          let query = sb.from("click_events")
            .select("*, products(name, slug), vendors(name, slug)", { count: "exact" })
            .order("created_at", { ascending: false });
          if (productId) query = query.eq("product_id", productId);
          if (vendorId) query = query.eq("vendor_id", vendorId);
          const { data, count, error } = await query.range(offset, offset + limit - 1);
          if (error) return jsonResponse({ error: error.message }, 500);
          return jsonResponse({ rows: data ?? [], total: count ?? 0 });
        }

        if (resource === "users") {
          const page = Math.floor(offset / limit) + 1;
          const { data: list, error: listErr } = await sb.auth.admin.listUsers({ page, perPage: limit });
          if (listErr) return jsonResponse({ error: listErr.message }, 500);
          const ids = list.users.map((u) => u.id);
          const { data: roles } = await sb.from("user_roles").select("user_id, role").in("user_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
          const rolesByUser = new Map<string, string[]>();
          (roles ?? []).forEach((r) => {
            const arr = rolesByUser.get(r.user_id) ?? [];
            arr.push(r.role);
            rolesByUser.set(r.user_id, arr);
          });
          const { data: alertsCounts } = await sb.from("price_alerts").select("user_id").in("user_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
          const alertsByUser = new Map<string, number>();
          (alertsCounts ?? []).forEach((a) => alertsByUser.set(a.user_id, (alertsByUser.get(a.user_id) ?? 0) + 1));
          const filtered = q
            ? list.users.filter((u) => u.email?.toLowerCase().includes(q.toLowerCase()))
            : list.users;
          const rows = filtered.map((u) => ({
            id: u.id,
            email: u.email ?? "",
            created_at: u.created_at,
            last_sign_in_at: u.last_sign_in_at ?? null,
            roles: rolesByUser.get(u.id) ?? [],
            alerts_count: alertsByUser.get(u.id) ?? 0,
            email_confirmed: Boolean(u.email_confirmed_at),
          }));
          return jsonResponse({ rows, total: list.total ?? rows.length });
        }

        if (resource === "settings") {
          const { data, error } = await sb.from("app_settings").select("*").eq("id", true).maybeSingle();
          if (error) return jsonResponse({ error: error.message }, 500);
          return jsonResponse({ row: data });
        }

        if (resource === "lookups") {
          const [{ data: products }, { data: vendors }, { data: brands }, { data: categories }] = await Promise.all([
            sb.from("products").select("id, name, slug, brand").order("name").limit(2000),
            sb.from("vendors").select("id, name, slug").order("name").limit(500),
            sb.from("brands").select("id, name, slug").order("name").limit(1000),
            sb.from("categories").select("id, name, slug, sort_order").order("sort_order").order("name").limit(500),
          ]);
          return jsonResponse({ products: products ?? [], vendors: vendors ?? [], brands: brands ?? [], categories: categories ?? [] });
        }

        if (resource === "brands") {
          let query = sb.from("brands").select("*", { count: "exact" }).order("name");
          if (q) query = query.ilike("name", `%${q}%`);
          const { data, count, error } = await query.range(offset, offset + limit - 1);
          if (error) return jsonResponse({ error: error.message }, 500);
          return jsonResponse({ rows: data ?? [], total: count ?? 0 });
        }

        if (resource === "categories") {
          let query = sb.from("categories").select("*", { count: "exact" }).order("sort_order").order("name");
          if (q) query = query.ilike("name", `%${q}%`);
          const { data, count, error } = await query.range(offset, offset + limit - 1);
          if (error) return jsonResponse({ error: error.message }, 500);
          return jsonResponse({ rows: data ?? [], total: count ?? 0 });
        }

        if (resource === "regions") {
          let query = sb.from("regions").select("*", { count: "exact" }).order("name");
          if (q) query = query.ilike("name", `%${q}%`);
          const { data, count, error } = await query.range(offset, offset + limit - 1);
          if (error) return jsonResponse({ error: error.message }, 500);
          return jsonResponse({ rows: data ?? [], total: count ?? 0 });
        }

        if (resource === "districts" || resource === "cities") {
          let query = sb.from(resource).select("*", { count: "exact" }).order("name");
          if (q) query = query.ilike("name", `%${q}%`);
          const { data, count, error } = await query.range(offset, offset + limit - 1);
          if (error) return jsonResponse({ error: error.message }, 500);
          return jsonResponse({ rows: data ?? [], total: count ?? 0 });
        }

        if (resource === "variants") {
          const productId = url.searchParams.get("product_id");
          // Types regenerate post-migration; cast to any to access the new table.
          let query = (sb.from as unknown as (t: string) => any)("variants")
            .select("*", { count: "exact" })
            .order("created_at", { ascending: true });
          if (productId) query = query.eq("product_id", productId);
          const { data, count, error } = await query.range(offset, offset + limit - 1);
          if (error) return jsonResponse({ error: error.message }, 500);
          return jsonResponse({ rows: data ?? [], total: count ?? 0 });
        }






        if (resource === "scrape_targets") {
          const productId = url.searchParams.get("product_id");
          const vendorId = url.searchParams.get("vendor_id");
          let query = sb.from("scrape_targets")
            .select("*, products(name, slug), vendors(name, slug)", { count: "exact" })
            .order("updated_at", { ascending: false });
          if (productId) query = query.eq("product_id", productId);
          if (vendorId) query = query.eq("vendor_id", vendorId);
          const { data, count, error } = await query.range(offset, offset + limit - 1);
          if (error) return jsonResponse({ error: error.message }, 500);
          return jsonResponse({ rows: data ?? [], total: count ?? 0 });
        }

        if (resource === "scrape_runs") {
          const status = url.searchParams.get("status");
          const productId = url.searchParams.get("product_id");
          const vendorId = url.searchParams.get("vendor_id");
          const since = url.searchParams.get("since"); // ISO date
          let query = sb.from("scrape_runs")
            .select("*, products(name, slug), vendors(name, slug)", { count: "exact" })
            .order("started_at", { ascending: false });
          if (status) query = query.eq("status", status as "success" | "failed" | "skipped" | "needs_review");
          if (productId) query = query.eq("product_id", productId);
          if (vendorId) query = query.eq("vendor_id", vendorId);
          if (since) query = query.gte("started_at", since);
          const { data, count, error } = await query.range(offset, offset + limit - 1);
          if (error) return jsonResponse({ error: error.message }, 500);
          return jsonResponse({ rows: data ?? [], total: count ?? 0 });
        }

        if (resource === "attribute_axes") {
          let query = (sb.from as unknown as (t: string) => any)("attribute_axes")
            .select("*", { count: "exact" })
            .order("name");
          if (q) query = query.ilike("name", `%${q}%`);
          const { data, count, error } = await query.range(offset, offset + limit - 1);
          if (error) return jsonResponse({ error: error.message }, 500);
          return jsonResponse({ rows: data ?? [], total: count ?? 0 });
        }

          return jsonResponse({ error: "unknown_resource" }, 400);
        };
        // Seed a signed CSRF token on safe authenticated requests so writes can echo it.
        return withCsrfToken(request, await inner(), auth.ctx);
      },

      POST: async ({ request }) =>
        guardAdmin(request, async (ctx) => {
          const uid = ctx.userId;
          const body = await request.json().catch(() => null);
          const parsed = actionSchema.safeParse(body);
          if (!parsed.success) {
            return jsonResponse({ error: "invalid_body", details: parsed.error.flatten() }, 400);
          }
          const { resource, action } = parsed.data;
          const payload = parsed.data.payload as Record<string, unknown>;
          const sb = supabaseAdmin;

        if (resource === "products") {
          if (action === "create") {
            const { data, error } = await sb.from("products").insert(payload as never).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "update") {
            const { id, ...rest } = payload as { id: string };
            const { data, error } = await sb.from("products").update(rest as never).eq("id", id).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "delete") {
            const { error } = await sb.from("products").delete().eq("id", (payload as { id: string }).id);
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ success: true });
          }
        }

        if (resource === "vendors") {
          if (action === "create") {
            const { data, error } = await sb.from("vendors").insert(payload as never).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "update") {
            const { id, ...rest } = payload as { id: string };
            const { data, error } = await sb.from("vendors").update(rest as never).eq("id", id).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "delete") {
            const { error } = await sb.from("vendors").delete().eq("id", (payload as { id: string }).id);
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ success: true });
          }
        }

        if (resource === "prices") {
          if (action === "create") {
            const { data, error } = await sb.from("prices").insert(payload as never).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "update") {
            const { id, ...rest } = payload as { id: string };
            const { data, error } = await sb.from("prices").update(rest as never).eq("id", id).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "delete") {
            const { error } = await sb.from("prices").delete().eq("id", (payload as { id: string }).id);
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ success: true });
          }
          if (action === "bulk") {
            const rows = (payload as { rows: Array<Record<string, unknown>> }).rows;
            if (rows.length === 0) return jsonResponse({ error: "no_rows" }, 400);
            // Upsert by (product_id, vendor_id): try update by composite, otherwise insert.
            // Simple approach: for each row, upsert via select-then-update/insert.
            let updated = 0, inserted = 0, failed = 0;
            const errors: string[] = [];
            for (const row of rows) {
              try {
                const { data: existing } = await sb.from("prices")
                  .select("id")
                  .eq("product_id", row.product_id as string)
                  .eq("vendor_id", row.vendor_id as string)
                  .maybeSingle();
                if (existing) {
                  const { error } = await sb.from("prices").update(row as never).eq("id", existing.id);
                  if (error) { failed++; errors.push(error.message); } else updated++;
                } else {
                  const { error } = await sb.from("prices").insert(row as never);
                  if (error) { failed++; errors.push(error.message); } else inserted++;
                }
              } catch (e) {
                failed++;
                errors.push((e as Error).message);
              }
            }
            return jsonResponse({ success: true, updated, inserted, failed, errors: errors.slice(0, 10) });
          }
        }

        if (resource === "history") {
          if (action === "create") {
            const { data, error } = await sb.from("price_history").insert(payload as never).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "delete") {
            const { error } = await sb.from("price_history").delete().eq("id", (payload as { id: string }).id);
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ success: true });
          }
        }

        if (resource === "users") {
          const p = payload as { user_id: string; role: "admin" | "user" };
          if (action === "set_role") {
            // Prevent self-demotion safety not enforced here for setting; only on unset.
            const { error } = await sb.from("user_roles").upsert([{ user_id: p.user_id, role: p.role }], { onConflict: "user_id,role" });
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ success: true });
          }
          if (action === "unset_role") {
            // Don't allow removing your own admin role if you're the last admin.
            if (p.user_id === uid && p.role === "admin") {
              const { count } = await sb.from("user_roles").select("id", { count: "exact", head: true }).eq("role", "admin");
              if ((count ?? 0) <= 1) return jsonResponse({ error: "cannot_remove_last_admin" }, 400);
            }
            const { error } = await sb.from("user_roles").delete().eq("user_id", p.user_id).eq("role", p.role);
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ success: true });
          }
        }

        if (resource === "settings" && action === "update") {
          const updates = { ...payload, updated_at: new Date().toISOString() };
          const { data, error } = await sb.from("app_settings").update(updates as never).eq("id", true).select().single();
          if (error) return jsonResponse({ error: error.message }, 400);
          return jsonResponse({ row: data });
        }

        if (resource === "scrape_targets") {
          if (action === "create") {
            const { data, error } = await sb.from("scrape_targets").insert(payload as never).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "update") {
            const { id, ...rest } = payload as { id: string };
            const { data, error } = await sb.from("scrape_targets").update(rest as never).eq("id", id).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "delete") {
            const { error } = await sb.from("scrape_targets").delete().eq("id", (payload as { id: string }).id);
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ success: true });
          }
        }

        if (resource === "brands") {
          if (action === "create") {
            const p = payload as { name: string; slug?: string };
            const slug = (p.slug && p.slug.trim()) || slugify(p.name);
            if (!slug) return jsonResponse({ error: "invalid_slug" }, 400);
            const { data, error } = await sb.from("brands").insert({ name: p.name.trim(), slug } as never).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "update") {
            const p = payload as { id: string; name: string; slug?: string };
            const updates: Record<string, unknown> = { name: p.name.trim() };
            if (p.slug && p.slug.trim()) updates.slug = p.slug.trim();
            const { data, error } = await sb.from("brands").update(updates as never).eq("id", p.id).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "delete") {
            const { error } = await sb.from("brands").delete().eq("id", (payload as { id: string }).id);
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ success: true });
          }
        }

        if (resource === "categories") {
          if (action === "create") {
            const p = payload as { name: string; slug?: string; sort_order?: number; parent_id?: string | null };
            const slug = (p.slug && p.slug.trim()) || slugify(p.name);
            if (!slug) return jsonResponse({ error: "invalid_slug" }, 400);
            const { data, error } = await sb.from("categories").insert({
              name: p.name.trim(),
              slug,
              sort_order: p.sort_order ?? 0,
              parent_id: p.parent_id ?? null,
            } as never).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "update") {
            const p = payload as { id: string; name: string; slug?: string; sort_order?: number; parent_id?: string | null };
            const updates: Record<string, unknown> = { name: p.name.trim() };
            if (p.slug && p.slug.trim()) updates.slug = p.slug.trim();
            if (typeof p.sort_order === "number") updates.sort_order = p.sort_order;
            if (p.parent_id !== undefined) {
              if (p.parent_id === p.id) return jsonResponse({ error: "category_cannot_be_its_own_parent" }, 400);
              updates.parent_id = p.parent_id;
            }
            const { data, error } = await sb.from("categories").update(updates as never).eq("id", p.id).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "delete") {
            const { error } = await sb.from("categories").delete().eq("id", (payload as { id: string }).id);
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ success: true });
          }
        }


        if (resource === "regions") {
          if (action === "create") {
            const p = payload as { name: string; slug?: string };
            const slug = (p.slug && p.slug.trim()) || slugify(p.name);
            if (!slug) return jsonResponse({ error: "invalid_slug" }, 400);
            const { data, error } = await sb.from("regions").insert({ name: p.name.trim(), slug } as never).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "update") {
            const p = payload as { id: string; name: string; slug?: string };
            const updates: Record<string, unknown> = { name: p.name.trim() };
            if (p.slug && p.slug.trim()) updates.slug = p.slug.trim();
            const { data, error } = await sb.from("regions").update(updates as never).eq("id", p.id).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "delete") {
            const { error } = await sb.from("regions").delete().eq("id", (payload as { id: string }).id);
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ success: true });
          }
        }

        if (resource === "districts" || resource === "cities") {
          const table = resource;
          if (action === "create") {
            const p = payload as { name: string; slug?: string };
            const slug = (p.slug && p.slug.trim()) || slugify(p.name);
            if (!slug) return jsonResponse({ error: "invalid_slug" }, 400);
            const { data, error } = await sb.from(table).insert({ name: p.name.trim(), slug } as never).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "update") {
            const p = payload as { id: string; name: string; slug?: string };
            const updates: Record<string, unknown> = { name: p.name.trim() };
            if (p.slug && p.slug.trim()) updates.slug = p.slug.trim();
            const { data, error } = await sb.from(table).update(updates as never).eq("id", p.id).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "delete") {
            const { error } = await sb.from(table).delete().eq("id", (payload as { id: string }).id);
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ success: true });
          }
        }

        if (resource === "variants") {
          // Cast bypasses outdated types; the variants table exists in the DB.
          const sbAny = sb as unknown as {
            from: (t: string) => {
              select: (s: string) => any;
              insert: (p: any) => any;
              update: (p: any) => any;
              delete: () => any;
              upsert: (p: any, opts?: any) => any;
            };
          };
          if (action === "create") {
            const p = payload as { product_id: string; sku?: string; attributes?: Record<string,string>; image_url?: string | null; is_default?: boolean };
            const sku = p.sku?.trim() || Object.values(p.attributes ?? {}).map(slugify).join("-") || "default";
            const { data, error } = await sbAny.from("variants").insert({
              product_id: p.product_id, sku, attributes: p.attributes ?? {},
              image_url: p.image_url ?? null, is_default: p.is_default ?? false,
            }).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "update") {
            const { id, product_id: _pid, ...rest } = payload as { id: string; product_id: string } & Record<string, unknown>;
            void _pid;
            const { data, error } = await sbAny.from("variants").update(rest).eq("id", id).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "delete") {
            const { error } = await sbAny.from("variants").delete().eq("id", (payload as { id: string }).id);
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ success: true });
          }
          if (action === "regenerate") {
            // Read product's attribute_axes, generate Cartesian product, upsert
            // (matching on attributes) missing rows. Existing rows + extras stay.
            const productId = (payload as { product_id: string }).product_id;
            const { data: prod, error: prodErr } = await sb.from("products")
              .select("id, slug, attribute_axes")
              .eq("id", productId)
              .maybeSingle();
            if (prodErr || !prod) return jsonResponse({ error: "product_not_found" }, 404);
            type Axis = { slug: string; name: string; values: string[] };
            const axes = ((prod as { attribute_axes?: unknown }).attribute_axes as Axis[] | null) ?? [];
            if (!Array.isArray(axes) || axes.length === 0) {
              return jsonResponse({ success: true, created: 0, skipped: 0, note: "no_axes" });
            }
            // Cartesian product
            let combos: Record<string, string>[] = [{}];
            for (const a of axes) {
              const next: Record<string, string>[] = [];
              for (const acc of combos) for (const v of a.values) next.push({ ...acc, [a.slug]: v });
              combos = next;
            }
            // Load existing variants for diff
            const { data: existing } = await sbAny.from("variants").select("id, attributes").eq("product_id", productId);
            const existingKeys = new Set<string>(
              ((existing as Array<{ attributes: Record<string, string> }>) ?? []).map((v) => stableKey(v.attributes))
            );
            const productSlug = (prod as { slug: string }).slug;
            const toInsert: Array<{ product_id: string; sku: string; attributes: Record<string, string>; is_default: boolean }> = [];
            let isDefaultAssigned = ((existing as unknown[]) ?? []).length > 0;
            for (const c of combos) {
              const key = stableKey(c);
              if (existingKeys.has(key)) continue;
              const sku = [productSlug, ...Object.values(c).map(slugify)].filter(Boolean).join("-");
              const setDefault = !isDefaultAssigned;
              if (setDefault) isDefaultAssigned = true;
              toInsert.push({ product_id: productId, sku, attributes: c, is_default: setDefault });
            }
            if (toInsert.length > 0) {
              const { error: insErr } = await sbAny.from("variants").insert(toInsert);
              if (insErr) return jsonResponse({ error: insErr.message }, 400);
            }
            return jsonResponse({ success: true, created: toInsert.length, skipped: combos.length - toInsert.length });
          }
        }

        if (resource === "attribute_axes") {
          const sbAny = sb as unknown as { from: (t: string) => any };
          if (action === "create") {
            const p = payload as { name: string; slug?: string; default_values?: string[] };
            const slug = (p.slug && p.slug.trim()) || slugify(p.name);
            if (!slug) return jsonResponse({ error: "invalid_slug" }, 400);
            const { data, error } = await sbAny.from("attribute_axes").insert({
              name: p.name.trim(), slug, default_values: p.default_values ?? [],
            }).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "update") {
            const p = payload as { id: string; name: string; slug?: string; default_values?: string[] };
            const updates: Record<string, unknown> = { name: p.name.trim() };
            if (p.slug && p.slug.trim()) updates.slug = p.slug.trim();
            if (p.default_values) updates.default_values = p.default_values;
            const { data, error } = await sbAny.from("attribute_axes").update(updates).eq("id", p.id).select().single();
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ row: data });
          }
          if (action === "delete") {
            const { error } = await sbAny.from("attribute_axes").delete().eq("id", (payload as { id: string }).id);
            if (error) return jsonResponse({ error: error.message }, 400);
            return jsonResponse({ success: true });
          }
        }

          return jsonResponse({ error: "unknown_action" }, 400);
        }),
    },
  },
});
