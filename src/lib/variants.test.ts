import { describe, expect, it } from "vitest";
import { normalizeAxes } from "./variants";

describe("normalizeAxes", () => {
  it("converts legacy object maps with readable labels", () => {
    expect(normalizeAxes({ platform: ["PS5", "PS4"], condition: ["New"] })).toEqual([
      { slug: "platform", name: "Platform", values: ["PS5", "PS4"] },
      { slug: "condition", name: "Condition", values: ["New"] },
    ]);
  });
  it("preserves canonical arrays", () => {
    const axes = [{ slug: "storage", name: "Storage", values: ["128GB", "256GB"] }];
    expect(normalizeAxes(axes)).toEqual(axes);
  });
  it("returns [] for null or malformed input", () => {
    expect(normalizeAxes(null)).toEqual([]);
    expect(normalizeAxes(42)).toEqual([]);
    expect(normalizeAxes([null, "x"])).toEqual([]);
  });
});
