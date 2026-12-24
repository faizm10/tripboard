import { describe, expect, it } from "vitest";
import { demoTrips } from "@/lib/demo-data";
import { EMPTY_PREFERENCES, type Preferences } from "@/lib/preferences";
import type { Place, Trip, TripExpense } from "@/lib/types";
import { budgetBreakdown, moneyNameFor, verifyGroup } from "./group-checks";

const traveler = (userId: string, name: string, preferences: Partial<Preferences>) => ({ userId, name, preferences: { ...EMPTY_PREFERENCES, ...preferences }, source: "trip" as const });
const expense = (amountCents: number, people: string[], kind: TripExpense["kind"] = "expense"): TripExpense => ({ id: crypto.randomUUID(), title: "Dinner", amountCents, paidBy: people[0], split: { mode: "equal", people }, kind });
const stop = (plannedDate: string, overrides: Partial<Place> = {}): Place => ({ ...demoTrips[0].places[0], id: crypto.randomUUID(), plannedDate, dayStopType: "must-do", category: "See", ...overrides });

const base: Trip = { ...demoTrips[0], startDate: "2026-04-10", endDate: "2026-04-13", places: [], travelers: [] };

describe("moneyNameFor", () => {
  it("matches exactly, then by a unique first name", () => {
    expect(moneyNameFor("Sam Lee", ["sam lee", "Ana"])).toBe("sam lee");
    expect(moneyNameFor("Sam Lee", ["Sam", "Ana"])).toBe("Sam");
    expect(moneyNameFor("Sam Lee", ["Sam K", "Sam P"])).toBeNull();
  });
});

describe("budgetBreakdown", () => {
  it("compares each share with the budget and ignores repayments", () => {
    const trip: Trip = {
      ...base,
      travelers: [traveler("a", "Ana", { budget: { amountCents: 10_000, currency: "CAD" } }), traveler("b", "Ben", {})],
      finances: { currency: "CAD", people: ["Ana", "Ben"], expenses: [expense(8_000, ["Ana", "Ben"]), expense(4_000, ["Ben"], "payment")] },
    };
    expect(budgetBreakdown(trip)).toMatchObject([
      { name: "Ana", shareCents: 4_000, comparable: true },
      { name: "Ben", shareCents: 4_000, budget: null },
    ]);
  });

  it("won't compare a budget in another currency", () => {
    const trip: Trip = { ...base, travelers: [traveler("a", "Ana", { budget: { amountCents: 100, currency: "USD" } })], finances: { currency: "CAD", people: ["Ana"], expenses: [] } };
    expect(budgetBreakdown(trip)[0].comparable).toBe(false);
  });
});

describe("verifyGroup", () => {
  it("warns when the trip runs past someone's dates", () => {
    const trip = { ...base, travelers: [traveler("a", "Ana", { availability: { from: "2026-04-10", to: "2026-04-12" } })] };
    expect(verifyGroup(trip)).toMatchObject([{ code: "outside_availability" }]);
  });

  it("warns when someone's share passes or nears their budget", () => {
    const over: Trip = { ...base, travelers: [traveler("a", "Ana", { budget: { amountCents: 3_000, currency: "CAD" } })], finances: { currency: "CAD", people: ["Ana"], expenses: [expense(4_000, ["Ana"])] } };
    expect(verifyGroup(over)).toMatchObject([{ code: "over_budget" }]);
    const near: Trip = { ...over, travelers: [traveler("a", "Ana", { budget: { amountCents: 4_200, currency: "CAD" } })] };
    expect(verifyGroup(near)).toMatchObject([{ code: "near_budget" }]);
  });

  it("flags a day busier than the strictest pace, counting only stops on the route", () => {
    const places = [
      ...Array.from({ length: 4 }, () => stop("2026-04-11")),
      stop("2026-04-11", { dayStopType: "optional" }),
      stop("2026-04-11", { dayStopType: "pick-one", dayChoiceGroup: "Dinner", dayChoiceSelected: false }),
      ...Array.from({ length: 3 }, () => stop("2026-04-12")),
    ];
    const trip = { ...base, places, travelers: [traveler("a", "Ana", { pace: "relaxed" }), traveler("b", "Ben", { pace: "packed" })] };
    expect(verifyGroup(trip)).toEqual([{ severity: "warning", code: "too_busy", message: "2026-04-11 has 4 stops; Ana asked for a relaxed pace." }]);
  });

  it("is quiet when everything fits", () => {
    expect(verifyGroup({ ...base, travelers: [traveler("a", "Ana", { pace: "packed" })] })).toEqual([]);
  });
});
