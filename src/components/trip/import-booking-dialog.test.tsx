import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TripInbox } from "@/lib/inbound/store";

const getForwardingAddress = vi.fn();
const closeInboundMessage = vi.fn(async () => ({ ok: true as const, data: { status: "imported" } }));
vi.mock("@/app/trips/group-actions", () => ({
  getForwardingAddress: (...args: unknown[]) => getForwardingAddress(...args),
  closeInboundMessage: (...args: unknown[]) => closeInboundMessage(...(args as [])),
}));

const { ImportBookingDialog } = await import("./import-booking-dialog");

const inbox: TripInbox = {
  address: null,
  available: true,
  messages: [{
    id: "m1", fromAddress: "sam@example.com", subject: "Your Air Canada booking", status: "ready", error: null, receivedAt: new Date().toISOString(),
    found: { journeys: [{ mode: "flight", plannedDate: "2026-05-01", arrivalDate: "2026-05-02", airline: "Air Canada", flightNumber: "AC 856", departureAirport: "YYZ", arrivalAirport: "LHR", departureTime: "18:30", arrivalTime: "06:40", confirmationCode: "AB12CD" }], hotels: [] },
  }],
};

beforeEach(() => {
  getForwardingAddress.mockReset();
  closeInboundMessage.mockClear();
});

describe("ImportBookingDialog forwarding", () => {
  it("creates and shows the trip's forwarding address", async () => {
    getForwardingAddress.mockResolvedValue({ ok: true, data: { address: "trip-abc@in.tripboard.app" } });
    render(<ImportBookingDialog cities={[]} inbox={inbox} onAddHotel={vi.fn()} onAddJourney={vi.fn()} onClose={vi.fn()} tripId="t1" />);
    fireEvent.click(screen.getByRole("button", { name: "Get a forwarding address" }));
    expect(await screen.findByText("trip-abc@in.tripboard.app")).toBeTruthy();
    expect(getForwardingAddress).toHaveBeenCalledWith("t1", false);
  });

  it("reviews a forwarded email and marks it imported once added", async () => {
    const onAddJourney = vi.fn();
    const onClose = vi.fn();
    render(<ImportBookingDialog cities={[]} inbox={inbox} onAddHotel={vi.fn()} onAddJourney={onAddJourney} onClose={onClose} tripId="t1" />);
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(screen.getByText("YYZ → LHR")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add 1 to trip" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onAddJourney).toHaveBeenCalledWith(expect.objectContaining({ flightNumber: "AC 856" }), { confirmationCode: "AB12CD", source: "email" });
    expect(closeInboundMessage).toHaveBeenCalledWith("t1", "m1", "imported");
  });

  it("hides forwarding when there is no inbox", () => {
    render(<ImportBookingDialog cities={[]} onAddHotel={vi.fn()} onAddJourney={vi.fn()} onClose={vi.fn()} />);
    expect(screen.queryByText(/forward booking emails/i)).toBeNull();
  });
});
