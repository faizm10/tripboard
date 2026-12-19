import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DayTransitPlanner, toTimeInput, transitLegs, type TransitCity } from "@/components/trip/day-transit-planner";
import { saveTransitPlanSchema } from "@/lib/validators";
import type { RouteStop, TransitPlan } from "@/lib/types";

const stops: RouteStop[] = [
  { id: "hotel-home", name: "Our hotel", coordinates: [-74.01, 40.74] },
  { id: "park", name: "Village park", coordinates: [-74, 40.73] },
  { id: "cafe", name: "Village cafe", coordinates: [-74.001, 40.732] },
  { id: "market", name: "Chelsea market", coordinates: [-74.006, 40.742] },
];
const date = "2026-10-10";
const savedPlan: TransitPlan = { id: "ride-1", plannedDate: date, from: stops[0], to: stops[3], departureTime: "13:30", note: "After lunch" };
const props = { date, stops, plans: [], onSave: vi.fn().mockResolvedValue(undefined), onRemove: vi.fn().mockResolvedValue(undefined) };
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

function chooseRide() {
  fireEvent.click(screen.getByRole("button", { name: "Plan transit" }));
  fireEvent.change(screen.getByLabelText("Transit from"), { target: { value: "hotel-home" } });
  fireEvent.change(screen.getByLabelText("Transit to"), { target: { value: "market" } });
}

describe("optional transit planning", () => {
  it("puts a ride in the gap between the stop it leaves and the next one", () => {
    const hop = { ...savedPlan, id: "hop", from: stops[1], to: stops[2] };
    const legs = transitLegs(stops, [hop, savedPlan]);
    expect(legs[0].direct).toBeNull();
    expect(legs[0].other.map((plan) => plan.id)).toEqual([savedPlan.id]);
    expect(legs[1].direct?.id).toBe("hop");
    expect(legs[2].direct).toBeNull();
  });

  it("orders saved rides by the itinerary and updates them when stops are reordered", () => {
    const parkRide = { ...savedPlan, id: "park-ride", from: stops[1] };
    const cafeRide = { ...savedPlan, id: "cafe-ride", from: stops[2] };
    const { rerender } = render(<DayTransitPlanner {...props} plans={[cafeRide, parkRide]} />);
    const rideNames = () => screen.getAllByRole("article").map((card) => card.querySelector("strong")?.textContent);
    expect(rideNames()).toEqual(["Village park → Chelsea market", "Village cafe → Chelsea market"]);
    rerender(<DayTransitPlanner {...props} stops={[stops[0], stops[2], stops[1], stops[3]]} plans={[cafeRide, parkRide]} />);
    expect(rideNames()).toEqual(["Village cafe → Chelsea market", "Village park → Chelsea market"]);
  });

  it("numbers choices in day order and preserves those numbers when an origin is excluded", () => {
    render(<DayTransitPlanner {...props} />);
    chooseRide();
    const labels = (name: string) => Array.from((screen.getByLabelText(name) as HTMLSelectElement).options).map((option) => option.textContent);
    expect(labels("Transit from")).toEqual(["Choose a starting point", "Hotel · Our hotel", "01 · Village park", "02 · Village cafe", "03 · Chelsea market"]);
    fireEvent.change(screen.getByLabelText("Transit from"), { target: { value: "park" } });
    expect(labels("Transit to")).toEqual(["Choose a destination", "Hotel · Our hotel", "02 · Village cafe", "03 · Chelsea market"]);
  });

  it("creates no automatic rides or Google Maps links", () => {
    render(<DayTransitPlanner {...props} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("lets the user choose non-adjacent endpoints and an optional departure time", async () => {
    render(<DayTransitPlanner {...props} />);
    chooseRide();
    fireEvent.change(screen.getByLabelText("Transit departure time"), { target: { value: "13:30" } });
    const url = new URL(screen.getByRole("link", { name: /Compare transit/ }).getAttribute("href")!);
    expect(url.searchParams.get("origin")).toBe("40.74,-74.01");
    expect(url.searchParams.get("destination")).toBe("40.742,-74.006");
    expect(url.searchParams.get("travelmode")).toBe("transit");
    expect(url.searchParams.has("waypoints")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Save transit plan" }));
    await waitFor(() => expect(props.onSave).toHaveBeenCalledWith({ plannedDate: date, id: undefined, from: stops[0], to: stops[3], departureTime: "13:30", note: "" }));
    await waitFor(() => expect(screen.queryByRole("form")).toBeNull());
  });

  it("does not save when the user cancels after comparing routes", () => {
    render(<DayTransitPlanner {...props} />);
    chooseRide();
    fireEvent.click(screen.getByRole("button", { name: "Cancel transit plan" }));
    expect(props.onSave).not.toHaveBeenCalled();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("keeps the draft and shows a retry error when persistence fails", async () => {
    render(<DayTransitPlanner {...props} onSave={vi.fn().mockRejectedValue(new Error("offline"))} />);
    chooseRide();
    fireEvent.click(screen.getByRole("button", { name: "Save transit plan" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect((screen.getByLabelText("Transit to") as HTMLSelectElement).value).toBe("market");
  });

  it("renders only the saved ride with its chosen time and endpoints", () => {
    render(<DayTransitPlanner {...props} plans={[savedPlan]} />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByText("Our hotel → Chelsea market")).toBeTruthy();
    expect(screen.getByText("Leave around 13:30")).toBeTruthy();
  });

  it("rejects invalid time, coordinates, and identical endpoints before persistence", () => {
    const valid = { ...savedPlan, id: undefined, tripId: "11111111-1111-4111-8111-111111111111" };
    expect(saveTransitPlanSchema.safeParse(valid).success).toBe(true);
    expect(saveTransitPlanSchema.safeParse({ ...valid, to: valid.from }).success).toBe(false);
    expect(saveTransitPlanSchema.safeParse({ ...valid, departureTime: "25:00" }).success).toBe(false);
    expect(saveTransitPlanSchema.safeParse({ ...valid, to: { ...valid.to, coordinates: [181, 90] } }).success).toBe(false);
  });

  it("finds Google transit options on request and fills the ride from the one picked", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      timedForTrip: true,
      options: [{ minutes: 32, departs: "1:35 PM", arrives: "2:07 PM", transfers: 1, steps: [{ kind: "walk", minutes: 4 }, { kind: "ride", line: "A", vehicle: "Subway", from: "14 St", to: "23 St" }, { kind: "ride", line: "L", vehicle: "Subway", from: "8 Av", to: "6 Av" }] }],
    })));
    vi.stubGlobal("fetch", fetchMock);
    render(<DayTransitPlanner {...props} />);
    chooseRide();
    fireEvent.change(screen.getByLabelText("Transit departure time"), { target: { value: "13:30" } });
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Find transit options" }));
    fireEvent.click(await screen.findByRole("button", { name: "Use A → L · 32 min" }));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ from: stops[0].coordinates, to: stops[3].coordinates, date, departureTime: "13:30" });
    expect((screen.getByLabelText("Transit departure time") as HTMLInputElement).value).toBe("13:35");
    expect((screen.getByLabelText("Transit note") as HTMLInputElement).value).toBe("A → L · 32 min");
  });

  it("falls back to Google Maps when transit options fail to load", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 502 })));
    render(<DayTransitPlanner {...props} />);
    chooseRide();
    fireEvent.click(screen.getByRole("button", { name: "Find transit options" }));
    expect(await screen.findByText(/Couldn’t load transit options/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Compare transit/ })).toBeTruthy();
  });

  it("looks up a European coach between the trip cities and keeps the fare off the note", async () => {
    const cities: TransitCity[] = [
      { id: "paris", name: "Paris", country: "France", sortOrder: 0, startDate: date, endDate: date },
      { id: "lyon", name: "Lyon", country: "France", sortOrder: 1, startDate: date, endDate: date },
    ];
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      timedForTrip: true,
      options: [{ minutes: 260, departs: "09:00", arrives: "13:20", transfers: 0, steps: [{ kind: "ride", line: "N123", vehicle: "Bus", from: "Paris", to: "Lyon" }] }],
    })));
    vi.stubGlobal("fetch", fetchMock);
    render(<DayTransitPlanner {...props} cities={cities} />);
    chooseRide();
    expect((screen.getByRole("button", { name: "Europe" }) as HTMLButtonElement).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Find transit options" }));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ source: "fernbus", region: "eu", from: "Paris, FR", to: "Lyon, FR", date, departureTime: "" });
    fireEvent.click(await screen.findByRole("button", { name: "Use N123 · 260 min" }));
    expect((screen.getByLabelText("Transit note") as HTMLInputElement).value).toContain("Fernbus timetable");
    expect((screen.getByLabelText("Transit departure time") as HTMLInputElement).value).toBe("09:00");
    expect(screen.getByRole("link", { name: /Fernbus timetable/ })).toBeTruthy();
  });

  it("uses the North American network for a US and Canadian trip", () => {
    const cities: TransitCity[] = [
      { id: "nyc", name: "New York", country: "United States", sortOrder: 0 },
      { id: "bos", name: "Boston", country: "Canada", sortOrder: 1 },
    ];
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ timedForTrip: true, options: [] })));
    vi.stubGlobal("fetch", fetchMock);
    render(<DayTransitPlanner {...props} cities={cities} />);
    chooseRide();
    expect((screen.getByRole("button", { name: "North America" }) as HTMLButtonElement).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Find transit options" }));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).region).toBe("us");
  });

  it("keeps coach networks off until the trip has two cities and shows a timetable error", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "City not found in this network: Paris, FR" }), { status: 422 }));
    vi.stubGlobal("fetch", fetchMock);
    const { rerender } = render(<DayTransitPlanner {...props} cities={[{ id: "paris", name: "Paris", country: "France", sortOrder: 0 }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Plan transit" }));
    expect((screen.getByRole("button", { name: "Europe" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "North America" }) as HTMLButtonElement).disabled).toBe(true);
    rerender(<DayTransitPlanner {...props} cities={[
      { id: "paris", name: "Paris", country: "France", sortOrder: 0 },
      { id: "lyon", name: "Lyon", country: "France", sortOrder: 1 },
    ]} />);
    fireEvent.click(screen.getByRole("button", { name: "Europe" }));
    fireEvent.change(screen.getByLabelText("Transit from"), { target: { value: "hotel-home" } });
    fireEvent.change(screen.getByLabelText("Transit to"), { target: { value: "market" } });
    fireEvent.click(screen.getByRole("button", { name: "Find transit options" }));
    expect(await screen.findByText("City not found in this network: Paris, FR")).toBeTruthy();
  });

  it("reads Google's 12- and 24-hour times into the time field", () => {
    expect(toTimeInput("9:05 AM")).toBe("09:05");
    expect(toTimeInput("10:07\u202fAM")).toBe("10:07");
    expect(toTimeInput("12:10 AM")).toBe("00:10");
    expect(toTimeInput("12:10 PM")).toBe("12:10");
    expect(toTimeInput("21:05")).toBe("21:05");
    expect(toTimeInput("soon")).toBe("");
  });
});
