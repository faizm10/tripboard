import { describe, expect, it } from "vitest";
import { demoTrips } from "@/lib/demo-data";
import { tripContext } from "./context";

describe("tripContext", () => {
  it("leads with the revision the agent read", () => {
    const context = tripContext({ ...demoTrips[0], revision: 12 });
    expect(context.revision).toBe(12);
    expect(context.text.startsWith("Trip revision: 12")).toBe(true);
    expect(context.truncated).toBe(false);
  });

  it("cuts to the budget and says so", () => {
    const context = tripContext(demoTrips[0], { maxChars: 300 });
    expect(context.text.length).toBeLessThanOrEqual(300);
    expect(context.truncated).toBe(true);
    expect(context.text).toContain("cut to fit");
  });
});
