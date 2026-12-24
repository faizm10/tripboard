import { describe, expect, it } from "vitest";
import { buildMapLegs, minutesLabel, pickRideOption, rideLabel, safeColor, splitAtWaypoints } from "./map-legs";
import type { TransitOption } from "./transit-routes";
import type { RouteStop, TransitPlan } from "./types";

const stop = (id: string, coordinates: [number, number]): RouteStop => ({ id, name: id.toUpperCase(), coordinates });
const a = stop("a", [0, 0]);
const b = stop("b", [1, 0]);
const c = stop("c", [2, 0]);
const ride = (from: RouteStop, to: RouteStop, note = "Line 2 · 18 min", departureTime = "10:40"): TransitPlan => ({ id: `${from.id}-${to.id}`, plannedDate: "2027-03-10", from, to, departureTime, note });
const option = (note: string, departs: string): TransitOption => ({ minutes: 18, departs, transfers: 0, steps: [{ kind: "ride", line: note, vehicle: "Subway", from: "x", to: "y" }] });

describe("buildMapLegs", () => {
  it("draws one leg per gap: a planned ride, then an unplanned dashed leg", () => {
    const { features } = buildMapLegs({ stops: [a, b, c], rides: [ride(a, b)] });
    expect(features.map((item) => [item.properties.leg, item.properties.kind, item.properties.style, item.properties.label])).toEqual([
      ["0", "ride", "solid", "Line 2 · 18 min"],
      ["1", "unplanned", "dashed", "No ride planned yet"],
    ]);
    expect(features[0].properties.title).toBe("A → B");
    expect(features[1].properties.labelled).toBe(false);
  });

  it("follows a ride's live path in its line colour, labelling the ride piece once", () => {
    const paths = new Map([["a-b", [
      { kind: "walk" as const, coordinates: [[0, 0], [0.1, 0]] as [number, number][] },
      { kind: "ride" as const, color: "#f23061", coordinates: [[0.1, 0], [0.9, 0]] as [number, number][] },
    ]]]);
    const { features } = buildMapLegs({ stops: [a, b], rides: [ride(a, b)], ridePaths: paths });
    expect(features.map((item) => [item.properties.kind, item.properties.style, item.properties.color, item.properties.labelled])).toEqual([
      ["walk", "dotted", "#8a8f98", false],
      ["ride", "solid", "#f23061", true],
    ]);
  });

  it("uses the street route for unplanned gaps when a travel mode is on, with each leg's time", () => {
    const street = { coordinates: [[0, 0], [0.5, 0.2], [1, 0], [1.5, 0.2], [2, 0]] as [number, number][], waypoints: [[0, 0], [1, 0], [2, 0]] as [number, number][], legSeconds: [720, 300] };
    const { features } = buildMapLegs({ stops: [a, b, c], rides: [ride(b, c)], mode: "walking", street });
    expect(features[0].properties).toMatchObject({ kind: "walking", style: "dotted", label: "Walk · 12 min" });
    expect(features[0].geometry.coordinates).toEqual([[0, 0], [0.5, 0.2], [1, 0]]);
    expect(features[1].properties.kind).toBe("ride");
  });

  it("draws straight mode legs while the street route loads, and ignores a route without a mode", () => {
    const loading = buildMapLegs({ stops: [a, b], rides: [], mode: "cycling" }).features[0];
    expect(loading.properties).toMatchObject({ kind: "cycling", style: "dashed", label: "Cycle" });
    expect(loading.geometry.coordinates).toEqual([[0, 0], [1, 0]]);
    const street = { coordinates: [[0, 0], [1, 0]] as [number, number][], waypoints: [[0, 0], [1, 0]] as [number, number][], legSeconds: [60] };
    expect(buildMapLegs({ stops: [a, b], rides: [], street }).features[0].properties.kind).toBe("unplanned");
  });

  it("skips gaps between stops at the same spot, and draws nothing for one stop", () => {
    expect(buildMapLegs({ stops: [a, { ...a, id: "a2" }], rides: [] }).features).toEqual([]);
    expect(buildMapLegs({ stops: [a], rides: [] }).features).toEqual([]);
  });
});

describe("splitAtWaypoints", () => {
  it("cuts a route into pieces between waypoints", () => {
    expect(splitAtWaypoints([[0, 0], [1, 1], [2, 0], [3, 1], [4, 0]], [[0, 0], [2, 0], [4, 0]])).toEqual([[[0, 0], [1, 1], [2, 0]], [[2, 0], [3, 1], [4, 0]]]);
  });

  it("falls back to a straight piece when two waypoints snap to the same point", () => {
    expect(splitAtWaypoints([[0, 0], [4, 0]], [[0, 0], [0.1, 0], [4, 0]])[0]).toEqual([[0, 0], [0.1, 0]]);
  });
});

describe("labels and colours", () => {
  it("keeps short ride notes and shortens long ones", () => {
    expect(rideLabel(ride(a, b))).toBe("Line 2 · 18 min");
    expect(rideLabel(ride(a, b, "Coach · FlixBus · Porto → Madrid · Fernbus timetable · verify times with the operator. No fares."))).toBe("Coach · 10:40");
    expect(rideLabel(ride(a, b, "", ""))).toBe("Ride");
  });

  it("picks the live option matching the saved ride", () => {
    const options = [option("1", "9:00 AM"), option("2", "10:40 AM")];
    expect(pickRideOption(options, ride(a, b, "2 · 18 min"))).toBe(options[1]);
    expect(pickRideOption(options, ride(a, b, "my note", "10:40"))).toBe(options[1]);
    expect(pickRideOption(options, ride(a, b, "my note", ""))).toBe(options[0]);
    expect(pickRideOption([], ride(a, b))).toBeNull();
  });

  it("formats minutes and rejects odd colours", () => {
    expect(minutesLabel(720)).toBe("12 min");
    expect(minutesLabel(3900)).toBe("1 h 5 min");
    expect(safeColor("#F23061")).toBe("#F23061");
    expect(safeColor("red")).toBe("#111111");
  });
});
