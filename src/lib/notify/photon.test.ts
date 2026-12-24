// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { e164, messageText, photonChannel, photonConfig } from "./photon";

afterEach(() => vi.unstubAllEnvs());

describe("e164", () => {
  it("normalises typed numbers", () => {
    expect(e164("+1 (416) 555-0100")).toBe("+14165550100");
    expect(e164("416 555 0100")).toBe("+14165550100");
    expect(e164("1-416-555-0100")).toBe("+14165550100");
    expect(e164("+44 20 7946 0958")).toBe("+442079460958");
  });

  it("rejects numbers it can't place", () => {
    expect(e164("555-0100")).toBeNull();
    expect(e164("+0123")).toBeNull();
    expect(e164("call me")).toBeNull();
  });
});

describe("messageText", () => {
  it("joins title, body and link and caps the length", () => {
    expect(messageText({ title: "AC 856 is cancelled", body: "Trip: London", url: "https://tripboard.app/trips/t1", severity: "critical", tag: "x" })).toBe("AC 856 is cancelled\n\nTrip: London\n\nhttps://tripboard.app/trips/t1");
    expect(messageText({ title: "x", body: "y".repeat(5000), url: "", severity: "info", tag: "x" }).length).toBe(1500);
  });
});

describe("photonChannel", () => {
  it("is off without a project key and id", () => {
    vi.stubEnv("PHOTON_API_TOKEN", "");
    vi.stubEnv("PHOTON_PROJECT_ID", "");
    expect(photonConfig()).toBeNull();
    expect(photonChannel({} as never).available()).toBe(false);
  });

  it("is on with them, webhook secret optional", () => {
    vi.stubEnv("PHOTON_API_TOKEN", "pho_sk_test");
    vi.stubEnv("PHOTON_PROJECT_ID", "pho_prj_test");
    vi.stubEnv("PHOTON_WEBHOOK_SECRET", "");
    expect(photonConfig()).toEqual({ token: "pho_sk_test", projectId: "pho_prj_test", webhookSecret: null });
    expect(photonChannel({} as never).available()).toBe(true);
  });
});
