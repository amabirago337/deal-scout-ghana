import { describe, expect, it } from "vitest";
import { canInstantClaim, ownsOffer, offerSchema, vendorProfileSchema } from "./vendor-validation";
const vendorA = "11111111-1111-4111-8111-111111111111";
const vendorB = "22222222-2222-4222-8222-222222222222";
describe("verified vendor claims", () => {
  it("requires confirmed exact email matching, trimmed and case insensitive", () => {
    expect(canInstantClaim(true, " Owner@SHOP.GH ", "owner@shop.gh", false)).toBe(true);
  });
  it("sends unconfirmed accounts to review", () => {
    expect(canInstantClaim(false, "owner@shop.gh", "owner@shop.gh", false)).toBe(false);
  });
  it("does not approve mismatched or missing business email", () => {
    expect(canInstantClaim(true, "owner@shop.gh", "other@shop.gh", false)).toBe(false);
    expect(canInstantClaim(true, "owner@shop.gh", null, false)).toBe(false);
  });
  it("cannot take over an active owner", () => {
    expect(canInstantClaim(true, "owner@shop.gh", "owner@shop.gh", true)).toBe(false);
  });
});
describe("offer ownership and input", () => {
  it("only active membership can manage the exact business", () => {
    const rows = [{ vendor_id: vendorA, status: "active" }];
    expect(ownsOffer(rows, vendorA)).toBe(true);
    expect(ownsOffer(rows, vendorB)).toBe(false);
    expect(ownsOffer([{ vendor_id: vendorA, status: "revoked" }], vendorA)).toBe(false);
  });
  it("requires positive finite GHS prices", () => {
    const input = {
      vendor_id: vendorA,
      product_id: vendorB,
      variant_id: null,
      price: 10,
      url: "https://shop.gh/item",
      in_stock: true,
    };
    expect(offerSchema.safeParse(input).success).toBe(true);
    for (const price of [0, -1, NaN, Infinity])
      expect(offerSchema.safeParse({ ...input, price }).success).toBe(false);
  });
  it("rejects unsafe listing URLs", () => {
    expect(
      offerSchema.safeParse({
        vendor_id: vendorA,
        product_id: vendorB,
        variant_id: null,
        price: 10,
        url: "javascript:alert(1)",
        in_stock: true,
      }).success,
    ).toBe(false);
  });
  it("validates business email and URLs", () => {
    expect(
      vendorProfileSchema.safeParse({
        name: "Shop",
        email: "not-an-email",
        phone: "0240000000",
        location: "Accra",
      }).success,
    ).toBe(false);
    expect(
      vendorProfileSchema.safeParse({
        name: "Shop",
        email: "owner@shop.gh",
        phone: "0240000000",
        location: "Accra",
        map_url: "ftp://shop.gh",
      }).success,
    ).toBe(false);
  });
  it("trims valid business emails before validating them", () => {
    const result = vendorProfileSchema.safeParse({
      name: "Shop",
      email: " owner@shop.gh ",
      phone: "0240000000",
      location: "Accra",
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.email).toBe("owner@shop.gh");
  });
  it("rejects missing required profile fields and overly long location details", () => {
    const input = { name: "Shop", email: "owner@shop.gh", phone: "0240000000", location: "Accra" };
    for (const field of ["name", "email", "phone", "location"])
      expect(vendorProfileSchema.safeParse({ ...input, [field]: null }).success).toBe(false);
    expect(vendorProfileSchema.safeParse({ ...input, region: "x".repeat(161) }).success).toBe(
      false,
    );
    expect(vendorProfileSchema.safeParse({ ...input, district: "x".repeat(161) }).success).toBe(
      false,
    );
    expect(vendorProfileSchema.safeParse({ ...input, landmark: "x".repeat(301) }).success).toBe(
      false,
    );
  });
});
