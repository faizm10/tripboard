import { describe, expect, it } from "vitest";
import { redactForApp, redactText } from "./redact";

describe("redactText", () => {
  it("hides emails, invite links and API keys", () => {
    const text = redactText("Ask mum@example.com, join https://tripboard.app/invite/abcdefghijklmnopqrstu or use sk-proj-abcdefghijklmnop1234");
    expect(text).not.toMatch(/mum@|abcdefghij|sk-proj/);
  });

  it("drops the query from links, which can carry booking tokens", () => {
    expect(redactText("[Hotel](https://book.example.com/view?token=s3cret#pin) ok")).toBe("[Hotel](https://book.example.com/view) ok");
  });

  it("hides codes that follow a booking word", () => {
    for (const line of ["Confirmation code: QX7RTM", "PNR ABCDEF", "booking ref HB-99817", "Reservation number is 4482910", "ref: KLMNOP"]) {
      expect(redactText(line), line).toContain("[hidden]");
    }
  });

  it("leaves ordinary writing alone", () => {
    for (const line of ["Booking Hotel Avenida for two nights", "Confirmation expected on Monday", "Reservation at Ramiro 19:30", "Ticket office opens at 9"]) {
      expect(redactText(line), line).toBe(line);
    }
  });
});

describe("redactForApp", () => {
  it("hides a trip's saved confirmation codes however they were typed", () => {
    const details = { kind: "journey" as const, refId: "f1", confirmationCode: "QX7RTM", travelerIds: [], source: "manual" as const, monitored: true };
    expect(redactForApp({ bookingDetails: { "journey:f1": details } }, "TAP flight qx7 rtm, seat 4A")).toBe("TAP flight [hidden], seat 4A");
  });
});
