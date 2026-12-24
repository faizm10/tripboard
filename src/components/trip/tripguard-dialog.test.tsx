import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TripGuardView } from "@/lib/tripguard/view";

const dismissIncident = vi.fn();
vi.mock("@/app/trips/group-actions", () => ({
  dismissIncident: (...args: unknown[]) => dismissIncident(...args),
}));

const { TripGuardDialog } = await import("./tripguard-dialog");

const view: TripGuardView = {
  enabled: true,
  incidents: [
    { id: "i1", kind: "weather", severity: "warning", title: "Heavy rain in Lisbon on 2026-05-02", detail: "Up to 40 mm expected.", subjectKey: "city:c1", status: "open", detectedAt: new Date().toISOString() },
    { id: "i2", kind: "advisory", severity: "warning", title: "Portugal travel advice changed", detail: "", subjectKey: "country:PT", status: "resolved", detectedAt: new Date().toISOString() },
  ],
  checks: [{ subjectKey: "city:c1", kind: "weather", label: "Lisbon", lastCheckedAt: new Date().toISOString(), nextCheckAt: null, lastError: null, summary: "Forecast looks fine through 2026-05-03" }],
};

const renderDialog = (current = view) => render(<TripGuardDialog demo={false} onClose={vi.fn()} tripId="trip" view={current} />);

beforeEach(() => {
  dismissIncident.mockReset();
});

describe("TripGuardDialog", () => {
  it("shows open alerts, what it checked and settled alerts", () => {
    renderDialog();
    expect(screen.getByRole("heading", { name: "1 thing to look at." })).toBeTruthy();
    expect(screen.getByText("Heavy rain in Lisbon on 2026-05-02")).toBeTruthy();
    expect(screen.getByText("Weather in Lisbon")).toBeTruthy();
    expect(screen.getByText(/Forecast looks fine through 2026-05-03 · checked/)).toBeTruthy();
    expect(screen.getByText("Portugal travel advice changed")).toBeTruthy();
  });

  it("doesn't offer to watch flights", () => {
    renderDialog();
    expect(screen.queryByRole("checkbox", { name: "Watch" })).toBeNull();
    expect(screen.queryByText(/delays, cancellations/)).toBeNull();
  });

  it("dismisses an alert", async () => {
    dismissIncident.mockResolvedValue({ ok: true, data: { dismissed: true } });
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Nothing needs you right now." })).toBeTruthy());
    expect(dismissIncident).toHaveBeenCalledWith("trip", "i1");
  });

  it("says when checks are switched off", () => {
    renderDialog({ ...view, enabled: false });
    expect(screen.getByText(/switched off/)).toBeTruthy();
  });
});
