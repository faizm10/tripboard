import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FlightPlanDialog } from "@/components/trip/flight-plan-dialog";
import type { TransitCity } from "@/components/trip/day-transit-planner";

const date = "2026-12-20";
const cities: TransitCity[] = [
  { id: "nyc", name: "New York", country: "United States", sortOrder: 0 },
  { id: "yyz", name: "Toronto", country: "Canada", sortOrder: 1 },
];
const europe: TransitCity[] = [
  { id: "paris", name: "Paris", country: "France", sortOrder: 0 },
  { id: "lyon", name: "Lyon", country: "France", sortOrder: 1 },
];

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("fills a bus from a Greyhound coach, including an overnight arrival", async () => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json({
    timedForTrip: true,
    options: [{
      minutes: 240,
      departs: "22:00",
      arrives: "02:00",
      departDate: "2026-12-20",
      arriveDate: "2026-12-21",
      transfers: 0,
      steps: [{ kind: "ride", line: "N2685", vehicle: "Bus", from: "New York", to: "Toronto" }],
    }],
  }));
  vi.stubGlobal("fetch", fetchMock);
  render(<FlightPlanDialog cities={cities} initialDate={date} mode="bus" onClose={() => {}} onSave={() => {}} />);

  expect(screen.getByRole("button", { name: "North America" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Find coaches" }));

  await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
    source: "fernbus",
    region: "us",
    from: "New York, US",
    to: "Toronto, CA",
    date,
    departureTime: "",
  });

  fireEvent.click(await screen.findByRole("button", { name: "Use N2685 22:00 → 02:00" }));
  expect((screen.getByLabelText("From") as HTMLInputElement).value).toBe("New York");
  expect((screen.getByLabelText("To") as HTMLInputElement).value).toBe("Toronto");
  expect((screen.getByLabelText("Departs date") as HTMLInputElement).value).toBe("2026-12-20");
  expect((screen.getByLabelText("Arrives date") as HTMLInputElement).value).toBe("2026-12-21");
  expect((screen.getByLabelText("Departs") as HTMLInputElement).value).toBe("22:00");
  expect((screen.getByLabelText("Arrives") as HTMLInputElement).value).toBe("02:00");
  expect((screen.getByLabelText(/Operator/) as HTMLInputElement).value).toBe("Greyhound");
  expect((screen.getByLabelText(/Bus no/) as HTMLInputElement).value).toBe("N2685");
});

it("searches the next day Fernbus says a coach runs", async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ error: "No direct or one-change trip found.", nextDate: "2026-10-12" }, { status: 422 }))
    .mockResolvedValueOnce(Response.json({ timedForTrip: true, options: [] }));
  vi.stubGlobal("fetch", fetchMock);
  render(<FlightPlanDialog cities={europe} initialDate="2026-10-10" mode="train" onClose={() => {}} onSave={() => {}} />);

  expect(screen.getByRole("button", { name: "Europe" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Find coaches" }));
  fireEvent.click(await screen.findByRole("button", { name: "Search 2026-10-12" }));

  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  expect(JSON.parse(fetchMock.mock.calls[1][1].body).date).toBe("2026-10-12");
  expect((screen.getByLabelText("Departs date") as HTMLInputElement).value).toBe("2026-10-12");
});

it("asks for two cities before looking up a coach", () => {
  render(<FlightPlanDialog cities={[cities[0]]} initialDate={date} mode="bus" onClose={() => {}} onSave={() => {}} />);
  expect(screen.getByText("Add at least two cities to look up a coach or train.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Find coaches" })).toBeNull();
});

it("leaves a flight as airport codes", () => {
  render(<FlightPlanDialog cities={cities} initialDate={date} mode="flight" onClose={() => {}} onSave={() => {}} />);
  expect(screen.queryByRole("button", { name: "Find coaches" })).toBeNull();
  expect(screen.queryByText("Add at least two cities to look up a coach or train.")).toBeNull();
});
