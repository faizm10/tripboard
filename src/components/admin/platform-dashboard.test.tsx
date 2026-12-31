import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { summarizeCosts } from "@/lib/google-costs";
import { GoogleCostCard } from "./platform-dashboard";

const summary = summarizeCosts([
  { date: "2026-12-03", name: "Opening hours", calls: 1540, cost: 15.38 },
  { date: "2026-12-20", name: "Place photos", calls: 1165, cost: 1.64 },
  { date: "2027-01-04", name: "Opening hours", calls: 40, cost: 0 },
], "2027-01-04");

const text = () => document.body.textContent?.replace(/\u00a0/g, " ") ?? "";

describe("GoogleCostCard", () => {
  it("shows billed cost and how it moved since the same days last month", () => {
    render(<GoogleCostCard costs={{ ok: true, source: "billed", currency: "CAD", billingError: null, ...summary }} />);
    expect(text()).toContain("Same days in DecemberCAD 15.38");
    expect(text()).toContain("Difference−CAD 15.38");
    expect(text()).toContain("All of DecemberCAD 17.02");
    expect(text()).toContain("Google Cloud · Billed");
  });

  it("says when it is an estimate, and why the billing export wasn't used", () => {
    render(<GoogleCostCard costs={{ ok: true, source: "estimated", currency: "USD", billingError: "Access denied", ...summary }} />);
    expect(text()).toContain("Google Cloud · Estimate");
    expect(screen.getByText("Access denied")).toBeTruthy();
  });

  it("explains itself without data", () => {
    render(<><GoogleCostCard costs={null} /><GoogleCostCard costs={{ ok: false, error: "Quota exceeded" }} /></>);
    expect(screen.getByText("Not connected")).toBeTruthy();
    expect(screen.getByText("Quota exceeded")).toBeTruthy();
  });
});
