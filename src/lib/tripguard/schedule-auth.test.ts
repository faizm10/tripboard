// @vitest-environment node
import { describe, expect, it } from "vitest";
import { scheduleAuthorized } from "./schedule-auth";

const secret = "a-long-random-cron-secret";
const request = (authorization?: string) => new Request("https://tripboard.test/api/tripguard/tick", { headers: authorization ? { authorization } : {} });

describe("scheduleAuthorized", () => {
  it("accepts the scheduler's bearer secret", () => {
    expect(scheduleAuthorized(request(`Bearer ${secret}`), secret)).toBe(true);
  });

  it("refuses wrong, missing or short secrets", () => {
    expect(scheduleAuthorized(request("Bearer nope"), secret)).toBe(false);
    expect(scheduleAuthorized(request(), secret)).toBe(false);
    expect(scheduleAuthorized(request("Bearer short"), "short")).toBe(false);
    expect(scheduleAuthorized(request("Bearer "), undefined)).toBe(false);
  });
});
