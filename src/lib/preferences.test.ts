import { describe, expect, it } from "vitest";
import { describePreferences, EMPTY_PREFERENCES, isEmptyPreferences, mergeTravelerPreferences, preferencesSchema, readPreferences, uniqueTags } from "@/lib/preferences";

describe("preferencesSchema", () => {
  it("fills every field with an empty default", () => {
    expect(preferencesSchema.parse({})).toEqual({ diet: [], interests: [], pace: null, budget: null, availability: null, mobility: "", notes: "" });
  });

  it("rejects an availability range that ends before it starts", () => {
    expect(preferencesSchema.safeParse({ availability: { from: "2026-05-10", to: "2026-05-01" } }).success).toBe(false);
  });

  it("rejects a lowercase currency", () => {
    expect(preferencesSchema.safeParse({ budget: { amountCents: 100, currency: "cad" } }).success).toBe(false);
  });
});

describe("readPreferences", () => {
  it("treats unreadable stored JSON as no preferences", () => {
    expect(readPreferences({ pace: "sprint" })).toEqual(EMPTY_PREFERENCES);
    expect(readPreferences(null)).toEqual(EMPTY_PREFERENCES);
  });
});

describe("uniqueTags", () => {
  it("drops blanks and case-insensitive repeats, keeping the first spelling", () => {
    expect(uniqueTags(["Vegan", " vegan ", "", "Halal"])).toEqual(["Vegan", "Halal"]);
  });
});

describe("describePreferences", () => {
  it("says when someone hasn't shared anything", () => {
    expect(describePreferences("Sam", EMPTY_PREFERENCES)).toBe("Sam: no preferences shared yet");
    expect(isEmptyPreferences(EMPTY_PREFERENCES)).toBe(true);
  });

  it("writes a single line the assistant can read", () => {
    const line = describePreferences("Sam", { ...EMPTY_PREFERENCES, diet: ["Vegetarian"], pace: "relaxed", budget: { amountCents: 150000, currency: "CAD" } });
    expect(line).toContain("diet Vegetarian");
    expect(line).toContain("relaxed pace");
    expect(line).toContain("budget");
  });
});

describe("mergeTravelerPreferences", () => {
  it("prefers trip preferences, then saved defaults, then nothing", () => {
    const merged = mergeTravelerPreferences(
      [{ userId: "a", name: "Ana" }, { userId: "b", name: "Ben" }, { userId: "c", name: "Cy" }],
      [{ userId: "a", preferences: { pace: "packed" } }],
      [{ userId: "a", preferences: { pace: "relaxed" } }, { userId: "b", preferences: { diet: ["Vegan"] } }],
    );
    expect(merged.map((traveler) => traveler.source)).toEqual(["trip", "default", "none"]);
    expect(merged[0].preferences.pace).toBe("packed");
    expect(merged[1].preferences.diet).toEqual(["Vegan"]);
  });
});
