// @vitest-environment node
import { describe, expect, it } from "vitest";
import { htmlToText, inboundAuthorized, inboxAddress, inboxTokenFrom, newInboxToken, parseInbound } from "./email";

const payload = {
  MessageID: "abc-123",
  From: "Sam Lee <Sam@Example.com>",
  FromFull: { Email: "Sam@Example.com" },
  To: "trip-abcdefghijklmnop2345@in.tripboard.app",
  ToFull: [{ Email: "trip-abcdefghijklmnop2345@in.tripboard.app" }],
  Subject: "Fwd: Your Air Canada booking AB12CD",
  TextBody: "",
  HtmlBody: "<html><head><style>p{color:red}</style></head><body><p>Flight AC 856</p><p>Toronto &amp; London</p></body></html>",
  Attachments: [{ Name: "invite.ics", ContentType: "text/calendar", Content: Buffer.from("BEGIN:VCALENDAR\nSUMMARY:AC 856").toString("base64") }],
};

describe("parseInbound", () => {
  it("reads sender, recipients, subject and text, including calendar invites", () => {
    const email = parseInbound(payload);
    expect(email.from).toBe("sam@example.com");
    expect(email.recipients).toEqual(["trip-abcdefghijklmnop2345@in.tripboard.app"]);
    expect(email.text).toContain("Flight AC 856");
    expect(email.text).toContain("Toronto & London");
    expect(email.text).not.toContain("color:red");
    expect(email.text).toContain("SUMMARY:AC 856");
  });

  it("rejects payloads without a message id", () => {
    expect(() => parseInbound({ Subject: "hi" })).toThrow();
  });
});

describe("forwarding addresses", () => {
  it("finds our token only on our domain", () => {
    expect(inboxTokenFrom(["someone@else.com", "trip-abcdefghijklmnop2345@in.tripboard.app"], "in.tripboard.app")).toBe("abcdefghijklmnop2345");
    expect(inboxTokenFrom(["trip-abcdefghijklmnop2345+tag@in.tripboard.app"], "IN.tripboard.app")).toBe("abcdefghijklmnop2345");
    expect(inboxTokenFrom(["trip-abcdefghijklmnop2345@evil.app"], "in.tripboard.app")).toBeNull();
    expect(inboxTokenFrom(["trip-short@in.tripboard.app"], "in.tripboard.app")).toBeNull();
  });

  it("makes readable, matching tokens", () => {
    const token = newInboxToken();
    expect(token).toMatch(/^[a-z2-7]{20}$/);
    expect(inboxTokenFrom([inboxAddress(token, "in.tripboard.app")], "in.tripboard.app")).toBe(token);
  });

  it("keeps line breaks between blocks", () => {
    expect(htmlToText("<div>One</div><div>Two<br>Three</div>")).toBe("One\nTwo\nThree");
  });
});

describe("inboundAuthorized", () => {
  const secret = "a-long-inbound-secret";
  it("accepts Basic auth or ?secret=, and fails closed", () => {
    const basic = new Request("https://x.test/api/inbound/email", { method: "POST", headers: { authorization: `Basic ${Buffer.from(`postmark:${secret}`).toString("base64")}` } });
    expect(inboundAuthorized(basic, secret)).toBe(true);
    expect(inboundAuthorized(new Request(`https://x.test/api/inbound/email?secret=${secret}`, { method: "POST" }), secret)).toBe(true);
    expect(inboundAuthorized(new Request("https://x.test/api/inbound/email?secret=wrong", { method: "POST" }), secret)).toBe(false);
    expect(inboundAuthorized(new Request(`https://x.test/api/inbound/email?secret=${secret}`, { method: "POST" }), undefined)).toBe(false);
  });
});
