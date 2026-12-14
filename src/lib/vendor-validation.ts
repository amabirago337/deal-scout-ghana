import { z } from "zod";

export const httpUrl = z
  .string()
  .trim()
  .max(2048)
  .url()
  .refine((value) => /^https?:\/\//i.test(value), "Use an http or https URL");
export const optionalUrl = z.union([httpUrl, z.literal("")]).default("");
export const vendorProfileSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().pipe(z.email().max(254)),
  phone: z.string().trim().min(3).max(60),
  location: z.string().trim().min(1).max(160),
  region: z.string().trim().max(160).default(""),
  district: z.string().trim().max(160).default(""),
  landmark: z.string().trim().max(300).default(""),
  website_url: optionalUrl,
  map_url: optionalUrl,
  logo_url: optionalUrl,
});
export const offerSchema = z.object({
  vendor_id: z.uuid(),
  product_id: z.uuid(),
  variant_id: z.uuid().nullable(),
  price: z.number().finite().positive(),
  url: httpUrl,
  in_stock: z.boolean(),
  id: z.uuid().optional(),
});
export const vendorActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("claim"),
    vendor_id: z.uuid(),
    proof_note: z.string().trim().max(4000).default(""),
  }),
  z.object({ action: z.literal("create"), profile: vendorProfileSchema }),
  z.object({ action: z.literal("profile"), vendor_id: z.uuid(), profile: vendorProfileSchema }),
  offerSchema.extend({ action: z.literal("offer") }),
  z.object({ action: z.literal("remove"), vendor_id: z.uuid(), id: z.uuid() }),
  z.object({
    action: z.literal("request-product"),
    vendor_id: z.uuid(),
    product_name: z.string().trim().min(2).max(200),
    details: z.string().trim().max(4000).default(""),
    reference_url: optionalUrl,
  }),
  z.object({
    action: z.literal("review-claim"),
    request_id: z.uuid(),
    approve: z.boolean(),
    note: z.string().trim().max(4000).default(""),
  }),
  z.object({
    action: z.literal("review-product"),
    request_id: z.uuid(),
    approve: z.boolean(),
    note: z.string().trim().max(4000).default(""),
  }),
]);
export type VendorProfileInput = z.infer<typeof vendorProfileSchema>;
export function canInstantClaim(
  confirmed: boolean,
  accountEmail: string | null | undefined,
  businessEmail: string | null | undefined,
  hasOwner: boolean,
): boolean {
  const account = accountEmail?.trim().toLowerCase();
  const business = businessEmail?.trim().toLowerCase();
  return confirmed && !hasOwner && !!account && !!business && account === business;
}
export function ownsOffer(
  memberships: Array<{ vendor_id: string; status: string }>,
  vendorId: string,
): boolean {
  return memberships.some(
    (membership) => membership.vendor_id === vendorId && membership.status === "active",
  );
}
