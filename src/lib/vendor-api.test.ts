import { beforeEach, describe, expect, it, vi } from "vitest";
const sdk = vi.hoisted(() => ({
  getUser: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
  maybeSingle: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { getUser: sdk.getUser }, rpc: sdk.rpc, from: sdk.from }),
}));
import { vendorApi } from "./vendor-api.server";

const id = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
function request(input?: unknown, headers: Record<string, string> = {}) {
  return new Request("https://shop.test/api/vendor", {
    method: input ? "POST" : "GET",
    headers: {
      Authorization: "Bearer test-token",
      "Content-Type": "application/json",
      Origin: "https://shop.test",
      "X-DealScout-Vendor-Request": "1",
      ...headers,
    },
    ...(input ? { body: JSON.stringify(input) } : {}),
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  sdk.getUser.mockResolvedValue({ data: { user: { id } }, error: null });
  sdk.rpc.mockResolvedValue({ data: true, error: null });
  sdk.maybeSingle.mockResolvedValue({ data: null, error: null });
  const chain: Record<string, unknown> = {
    then: (resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(resolve),
    maybeSingle: sdk.maybeSingle,
  };
  for (const key of ["select", "eq", "in", "order", "limit", "ilike", "delete", "range"])
    chain[key] = vi.fn(() => chain);
  sdk.from.mockReturnValue(chain);
});
describe("vendor API security", () => {
  it("rejects missing tokens before accessing data", async () => {
    const response = await vendorApi(new Request("https://shop.test/api/vendor"));
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(sdk.getUser).not.toHaveBeenCalled();
  });
  it("rejects invalid tokens before accessing data", async () => {
    sdk.getUser.mockResolvedValue({ data: { user: null }, error: { message: "invalid" } });
    expect((await vendorApi(request())).status).toBe(401);
    expect(sdk.from).not.toHaveBeenCalled();
  });
  it("rejects non-admin moderation reads", async () => {
    sdk.rpc.mockResolvedValue({ data: false, error: null });
    const response = await vendorApi(
      new Request("https://shop.test/api/vendor?mode=moderation", {
        headers: { Authorization: "Bearer test-token" },
      }),
    );
    expect(response.status).toBe(403);
    expect(sdk.rpc).toHaveBeenCalledWith("has_role", { _user_id: id, _role: "admin" });
    expect(sdk.from).not.toHaveBeenCalled();
  });
  it("allows verified admin moderation reads with no-store", async () => {
    const response = await vendorApi(
      new Request("https://shop.test/api/vendor?mode=moderation", {
        headers: { Authorization: "Bearer test-token" },
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ claims: [], products: [] });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
  it("rejects cross-origin writes even with the custom header", async () => {
    const response = await vendorApi(
      request({ action: "claim", vendor_id: id }, { Origin: "https://evil.test" }),
    );
    expect(response.status).toBe(403);
    expect(sdk.rpc).not.toHaveBeenCalled();
  });
  it("requires the custom write header", async () => {
    expect(
      (
        await vendorApi(
          request({ action: "claim", vendor_id: id }, { "X-DealScout-Vendor-Request": "" }),
        )
      ).status,
    ).toBe(403);
    expect(sdk.rpc).not.toHaveBeenCalled();
  });
  it("rejects malformed and unsafe offer inputs before writes", async () => {
    expect(
      (
        await vendorApi(
          request({
            action: "offer",
            vendor_id: id,
            product_id: other,
            variant_id: null,
            price: -10,
            url: "javascript:alert(1)",
            in_stock: true,
          }),
        )
      ).status,
    ).toBe(400);
    expect(sdk.rpc).not.toHaveBeenCalled();
  });
  it("does not allow deletion without active membership", async () => {
    const response = await vendorApi(request({ action: "remove", vendor_id: other, id }));
    expect(response.status).toBe(403);
    expect(sdk.from).toHaveBeenCalledTimes(1);
    expect(sdk.from).toHaveBeenCalledWith("vendor_memberships");
  });
  it("delegates claim authority to the caller-scoped RPC, never supplied user IDs", async () => {
    await vendorApi(
      request({ action: "claim", vendor_id: other, user_id: other, status: "approved" }),
    );
    expect(sdk.rpc).toHaveBeenCalledWith("vendor_submit_claim", {
      p_vendor_id: other,
      p_proof_note: "",
    });
  });
  it("preserves deliberate ownership rejection", async () => {
    sdk.rpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "Not your business" },
    });
    const response = await vendorApi(
      request({ action: "request-product", vendor_id: other, product_name: "Requested phone" }),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Not your business" });
  });
  it("preserves the database rejection of an admin approving their own request", async () => {
    sdk.rpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "Another admin must approve your request" },
    });
    const response = await vendorApi(
      request({ action: "review-claim", request_id: other, approve: true }),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Another admin must approve your request" });
  });
  it("does not expose database permission or constraint details", async () => {
    sdk.rpc.mockResolvedValue({
      data: null,
      error: { code: "23505", message: "duplicate key violates private_constraint" },
    });
    const response = await vendorApi(request({ action: "claim", vendor_id: other }));
    expect(response.status).toBe(400);
    expect(await response.text()).not.toContain("private_constraint");
  });
  it("sanitizes unexpected internal errors", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    sdk.rpc.mockResolvedValue({
      data: null,
      error: { code: "XX000", message: "private database detail" },
    });
    const response = await vendorApi(request({ action: "claim", vendor_id: other }));
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("private database detail");
    vi.restoreAllMocks();
  });
});
