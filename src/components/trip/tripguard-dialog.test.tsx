import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Flight } from "@/lib/types";
import type { TripGuardView } from "@/lib/tripguard/view";

const dismissIncident = vi.fn();
const applyRecoveryOption = vi.fn();
const dismissRecoveryPlan = vi.fn();
const saveBookingDetails = vi.fn();
vi.mock("@/app/trips/group-actions", () => ({
  dismissIncident: (...args: unknown[]) => dismissIncident(...args),
  applyRecoveryOption: (...args: unknown[]) => applyRecoveryOption(...args),
  dismissRecoveryPlan: (...args: unknown[]) => dismissRecoveryPlan(...args),
  saveBookingDetails: (...args: unknown[]) => saveBookingDetails(...args),
}));

const { TripGuardDialog } = await import("./tripguard-dialog");

const flight: Flight = { id: "11111111-1111-4111-8111-111111111111", mode: "flight", plannedDate: "2026-05-01", arrivalDate: "2026-05-02", airline: "AC", flightNumber: "856", departureAirport: "YYZ", arrivalAirport: "LHR", departureTime: "18:30", arrivalTime: "06:40" };
const view: TripGuardView = {
  enabled: true,
  incidents: [
    { id: "i1", kind: "delay", severity: "warning", title: "AC 856 is delayed 45 minutes", detail: "Now leaving around 19:15.", subjectKey: `journey:${flight.id}`, status: "open", detectedAt: new Date().toISOString() },
    { id: "i2", kind: "gate_change", severity: "info", title: "Gate changed", detail: "", subjectKey: `journey:${flight.id}`, status: "resolved", detectedAt: new Date().toISOString() },
  ],
  checks: [{ subjectKey: `journey:${flight.id}`, kind: "flight", lastCheckedAt: new Date().toISOString(), nextCheckAt: null, lastError: null, summary: "Delayed · via FlightAware" }, { subjectKey: "city:c1", kind: "weather", label: "Lisbon", lastCheckedAt: new Date().toISOString(), nextCheckAt: null, lastError: null, summary: "Forecast looks fine through 2026-05-03" }],
};

function renderDialog(onDetailsSaved = vi.fn()) {
  render(<TripGuardDialog bookingDetails={{}} demo={false} flights={[flight]} onClose={vi.fn()} onDetailsSaved={onDetailsSaved} tripId="trip" view={view} />);
  return onDetailsSaved;
}

beforeEach(() => {
  dismissIncident.mockReset();
  saveBookingDetails.mockReset();
});

describe("TripGuardDialog", () => {
  it("shows open alerts, what it checked and settled alerts", () => {
    renderDialog();
    expect(screen.getByRole("heading", { name: "1 thing to look at." })).toBeTruthy();
    expect(screen.getByText("AC 856 is delayed 45 minutes")).toBeTruthy();
    expect(screen.getByText(/Delayed · via FlightAware · checked/)).toBeTruthy();
    expect(screen.getByText("Gate changed")).toBeTruthy();
    expect(screen.getByText("Weather in Lisbon")).toBeTruthy();
    expect(screen.getByText(/Forecast looks fine through 2026-05-03 · checked/)).toBeTruthy();
  });

  it("dismisses an alert", async () => {
    dismissIncident.mockResolvedValue({ ok: true, data: { dismissed: true } });
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Nothing needs you right now." })).toBeTruthy());
    expect(dismissIncident).toHaveBeenCalledWith("trip", "i1");
  });

  it("pauses watching a flight without losing its booking reference", async () => {
    saveBookingDetails.mockResolvedValue({ ok: true, data: { details: { kind: "journey", refId: flight.id, confirmationCode: "", travelerIds: [], source: "manual", monitored: false } } });
    const onDetailsSaved = renderDialog();
    fireEvent.click(screen.getByRole("checkbox", { name: "Watch" }));
    await waitFor(() => expect(saveBookingDetails).toHaveBeenCalledWith(expect.objectContaining({ monitored: false, confirmationCode: "" })));
    expect(onDetailsSaved).toHaveBeenCalledWith(expect.objectContaining({ monitored: false }));
  });
});

describe("TripGuardDialog recovery", () => {
  it("asks before applying a rebooking, then updates the trip", async () => {
    const op = { op: "update_journey" as const, journeyId: flight.id, airline: "Air Canada", flightNumber: "AC858", plannedDate: "2026-05-01", arrivalDate: "2026-05-02", departureTime: "21:00", arrivalTime: "09:10" };
    const cancelled: TripGuardView = {
      enabled: true,
      checks: [],
      incidents: [{ id: "c1", kind: "cancelled", severity: "critical", title: "AC 856 is cancelled", detail: "", subjectKey: `journey:${flight.id}`, status: "open", detectedAt: new Date().toISOString(),
        recovery: { id: "p1", status: "ready", summary: "AC 856 is cancelled. TripGuard found 1 later flight on the same route.", appliedOptionId: null, options: [
          { id: "rebook-1", kind: "rebook", title: "AC858 at 21:00", detail: "Lands 09:10.", ops: [op], issues: [] },
          { id: "contact", kind: "contact", title: "Contact the airline", detail: "", ops: [], issues: [] },
        ] },
        rights: [{ regime: "EU261", applies: "yes", headline: "EU rules cover this flight.", points: ["Compensation of €600 per person."], url: "https://europa.eu" }] }],
    };
    applyRecoveryOption.mockResolvedValue({ ok: true, data: { applied: "rebook-1" } });
    const onPlanApplied = vi.fn();
    render(<TripGuardDialog bookingDetails={{}} demo={false} flights={[flight]} onClose={vi.fn()} onDetailsSaved={vi.fn()} onPlanApplied={onPlanApplied} tripId="trip" view={cancelled} />);
    expect(screen.getByText(/TripGuard found 1 later flight/)).toBeTruthy();
    expect(screen.getByText("What you may be owed")).toBeTruthy();
    expect(screen.getByText("EU rules cover this flight.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "I’ve switched to this flight" }));
    fireEvent.click(screen.getByRole("button", { name: "Update trip" }));
    await waitFor(() => expect(applyRecoveryOption).toHaveBeenCalledWith("trip", "p1", "rebook-1"));
    await waitFor(() => expect(onPlanApplied).toHaveBeenCalledWith([op]));
    expect(screen.getByRole("heading", { name: "Nothing needs you right now." })).toBeTruthy();
  });
});
