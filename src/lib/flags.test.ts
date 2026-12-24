// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { disabledFeatures, featureEnabled, FEATURES } from "./flags";

afterEach(() => vi.unstubAllEnvs());

describe("disabledFeatures", () => {
  it("reads a comma list, ignoring case, spaces and unknown names", () => {
    expect([...disabledFeatures(" Tripguard_Briefs, inbound_email ,nonsense")]).toEqual(["tripguard_briefs", "inbound_email"]);
  });

  it("turns everything off with all, and nothing off when unset", () => {
    expect(disabledFeatures("all").size).toBe(FEATURES.length);
    expect(disabledFeatures(undefined).size).toBe(0);
  });
});

describe("featureEnabled", () => {
  it("keeps features on unless TRIPBOARD_DISABLE names them", () => {
    vi.stubEnv("TRIPBOARD_DISABLE", "tripguard_flights");
    expect(featureEnabled("tripguard_flights")).toBe(false);
    expect(featureEnabled("tripguard_conditions")).toBe(true);
  });
});
