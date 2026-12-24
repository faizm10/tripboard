import { personBalances } from "@/lib/finances";
import type { Preferences } from "@/lib/preferences";
import type { Trip } from "@/lib/types";
import type { Issue } from "./verify";

/** How each traveller's share of logged costs compares with the budget they set. */
export type PersonBudget = {
  userId: string;
  name: string;
  budget: Preferences["budget"];
  /** Their share of costs in the trip currency, or null when they aren't among the people splitting costs. */
  shareCents: number | null;
  currency: string;
  /** False when the budget is in another currency, so the two can't be compared honestly. */
  comparable: boolean;
};

const normalize = (name: string) => name.trim().toLowerCase();

/** Finds the Money name for a traveller: an exact match, else a unique match on first name. */
export function moneyNameFor(travelerName: string, people: string[]) {
  const exact = people.find((person) => normalize(person) === normalize(travelerName));
  if (exact) return exact;
  const first = normalize(travelerName).split(/\s+/)[0];
  const byFirst = people.filter((person) => normalize(person).split(/\s+/)[0] === first);
  return byFirst.length === 1 ? byFirst[0] : null;
}

export function budgetBreakdown(trip: Pick<Trip, "travelers" | "finances">): PersonBudget[] {
  const finances = trip.finances;
  const currency = finances?.currency ?? "USD";
  // Paying someone back settles a debt; it isn't spending, so it doesn't count toward a budget.
  const spending = finances?.expenses.filter((expense) => expense.kind !== "payment") ?? [];
  const owed = new Map(finances ? personBalances(finances.people, spending).map((balance) => [balance.name, balance.owedCents]) : []);
  return (trip.travelers ?? []).map((traveler) => {
    const moneyName = finances ? moneyNameFor(traveler.name, finances.people) : null;
    const budget = traveler.preferences.budget;
    return {
      userId: traveler.userId,
      name: traveler.name,
      budget,
      shareCents: moneyName ? owed.get(moneyName) ?? 0 : null,
      currency,
      comparable: !budget || budget.currency === currency,
    };
  });
}

const PACE_LIMITS = { relaxed: 3, balanced: 6 } as const;

/** Stops that are actually on the route that day: must-dos, plus the chosen option of each Pick one group. */
function routeStopsByDay(trip: Pick<Trip, "places">) {
  const counts = new Map<string, number>();
  for (const place of trip.places) {
    if (!place.plannedDate || place.category === "Transit") continue;
    if (place.dayStopType === "optional") continue;
    if (place.dayStopType === "pick-one" && !place.dayChoiceSelected) continue;
    counts.set(place.plannedDate, (counts.get(place.plannedDate) ?? 0) + 1);
  }
  return counts;
}

/**
 * Checks the plan against what each traveller said they want: whether the dates fit when they can
 * travel, whether their share of costs is past their budget, and whether a day is busier than the
 * pace they asked for. Everything here is a warning: the group decides what to do about it.
 */
export function verifyGroup(trip: Trip): Issue[] {
  const issues: Issue[] = [];
  const travelers = trip.travelers ?? [];

  for (const traveler of travelers) {
    const range = traveler.preferences.availability;
    if (!range || !trip.startDate || !trip.endDate) continue;
    if (trip.startDate < range.from || trip.endDate > range.to) {
      issues.push({ severity: "warning", code: "outside_availability", message: `${traveler.name} can travel ${range.from} to ${range.to}, but the trip runs ${trip.startDate} to ${trip.endDate}.` });
    }
  }

  for (const person of budgetBreakdown(trip)) {
    if (!person.budget || person.shareCents == null || !person.comparable) continue;
    if (person.shareCents > person.budget.amountCents) {
      issues.push({ severity: "warning", code: "over_budget", message: `${person.name}'s share of costs is past the budget they set.` });
    } else if (person.shareCents >= person.budget.amountCents * 0.9) {
      issues.push({ severity: "warning", code: "near_budget", message: `${person.name}'s share of costs is within 10% of their budget.` });
    }
  }

  const strictest = travelers
    .filter((traveler) => traveler.preferences.pace === "relaxed" || traveler.preferences.pace === "balanced")
    .sort((a, b) => PACE_LIMITS[a.preferences.pace as keyof typeof PACE_LIMITS] - PACE_LIMITS[b.preferences.pace as keyof typeof PACE_LIMITS]);
  if (strictest.length) {
    const pace = strictest[0].preferences.pace as keyof typeof PACE_LIMITS;
    const limit = PACE_LIMITS[pace];
    const who = strictest.filter((traveler) => traveler.preferences.pace === pace).map((traveler) => traveler.name).join(" and ");
    for (const [day, count] of [...routeStopsByDay(trip)].sort(([a], [b]) => a.localeCompare(b))) {
      if (count > limit) issues.push({ severity: "warning", code: "too_busy", message: `${day} has ${count} stops; ${who} asked for a ${pace} pace.` });
    }
  }
  return issues;
}
