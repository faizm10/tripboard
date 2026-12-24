// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { wants } from "./dispatch";
import { emailChannel } from "./email";
import { emailHtml, incidentMessage, meetsSeverity } from "./message";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const incident = { title: "AC 856 is cancelled", detail: "The airline has cancelled this flight.", severity: "critical" as const, fingerprint: "journey:j1:cancelled" };

describe("incident messages", () => {
  it("flags critical alerts and links back to TripGuard on the trip", () => {
    const message = incidentMessage(incident, { id: "t1", title: "London in May" }, "https://tripboard.app/");
    expect(message).toMatchObject({ title: "Action needed: AC 856 is cancelled", url: "https://tripboard.app/trips/t1?tripguard=1", tag: "journey:j1:cancelled" });
    expect(message.body).toContain("Trip: London in May");
  });

  it("escapes trip text in the email", () => {
    const html = emailHtml(incidentMessage({ ...incident, detail: "<script>alert(1)</script>" }, { id: "t1", title: "A & B" }, "https://tripboard.app"));
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("A &amp; B");
  });
});

describe("who gets what", () => {
  it("ranks severities", () => {
    expect(meetsSeverity("critical", "warning")).toBe(true);
    expect(meetsSeverity("info", "warning")).toBe(false);
  });

  it("respects each person's channel and level", () => {
    const settings = { email: false, push: true, minSeverity: "warning" as const, dailyBrief: true };
    expect(wants(settings, "email", "critical")).toBe(false);
    expect(wants(settings, "push", "warning")).toBe(true);
    expect(wants(settings, "message", "info")).toBe(false);
  });
});

describe("emailChannel", () => {
  it("is off without a key and sender", () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("TRIPGUARD_EMAIL_FROM", "");
    expect(emailChannel().available()).toBe(false);
  });

  it("sends once per alert and person through Resend", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("TRIPGUARD_EMAIL_FROM", "TripGuard <alerts@tripboard.app>");
    const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const message = incidentMessage(incident, { id: "t1", title: "London" }, "https://tripboard.app");
    expect(await emailChannel().send({ userId: "u1", name: "Sam", email: "sam@example.com" }, message)).toEqual({ sent: true });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(new Headers(init?.headers).get("Idempotency-Key")).toBe("journey:j1:cancelled:u1");
    expect(JSON.parse(String(init?.body))).toMatchObject({ to: ["sam@example.com"], subject: "Action needed: AC 856 is cancelled" });
  });

  it("skips people without an address", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("TRIPGUARD_EMAIL_FROM", "alerts@tripboard.app");
    expect(await emailChannel().send({ userId: "u1", name: "Sam", email: null }, incidentMessage(incident, { id: "t1", title: "x" }, "https://a.b"))).toEqual({ sent: false, reason: "No email address." });
  });
});
