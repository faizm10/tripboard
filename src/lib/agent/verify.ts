import type { Trip } from "@/lib/types";
import type { ChangeSet } from "./change-set";

/**
 * Deterministic checks on agent output and on the itinerary itself. They run before anything is
 * shown as a proposal, so a draft that breaks the trip's own facts is flagged, not trusted.
 */
export type Issue = {
  severity: "error" | "warning";
  code: string;
  message: string;
};

function tripDates(trip: Pick<Trip, "startDate" | "endDate">) {
  return { start: trip.startDate || null, end: trip.endDate || null };
}

function insideTrip(date: string, trip: Pick<Trip, "startDate" | "endDate">) {
  const { start, end } = tripDates(trip);
  return !start || !end || (date >= start && date <= end);
}

function nightsOf(startDate: string, endDate: string) {
  const nights: string[] = [];
  for (let day = new Date(`${startDate}T00:00:00Z`); day <= new Date(`${endDate}T00:00:00Z`) && nights.length < 120; day.setUTCDate(day.getUTCDate() + 1)) {
    nights.push(day.toISOString().slice(0, 10));
  }
  return nights;
}

/** Checks a proposed change set against the trip it would change. */
export function verifyChangeSet(trip: Trip, changeSet: Pick<ChangeSet, "ops">): Issue[] {
  const issues: Issue[] = [];
  const seen = new Set<string>();
  for (const op of changeSet.ops) {
    if (op.op === "add_place") {
      const key = `${op.fsqPlaceId}:${op.plannedDate ?? ""}`;
      if (seen.has(key)) issues.push({ severity: "warning", code: "duplicate_in_draft", message: `${op.name} appears twice for the same day.` });
      seen.add(key);
      if (op.plannedDate && !insideTrip(op.plannedDate, trip)) {
        issues.push({ severity: "error", code: "date_outside_trip", message: `${op.name} is planned for ${op.plannedDate}, outside the trip dates.` });
      }
      if (trip.places.some((place) => place.fsqPlaceId === op.fsqPlaceId && (place.plannedDate ?? null) === op.plannedDate)) {
        issues.push({ severity: "warning", code: "already_in_trip", message: `${op.name} is already on the trip for that day.` });
      }
    }
    if (op.op === "add_day_note" && !insideTrip(op.plannedDate, trip)) {
      issues.push({ severity: "error", code: "date_outside_trip", message: `A day note is dated ${op.plannedDate}, outside the trip dates.` });
    }
    if (op.op === "add_expense" && op.currency && trip.finances && op.currency !== trip.finances.currency) {
      issues.push({ severity: "warning", code: "foreign_currency", message: `${op.title} is in ${op.currency}; the trip's money is kept in ${trip.finances.currency}.` });
    }
  }
  return issues;
}

/** Minutes since the day's start for "HH:MM", or null when unknown. */
function clock(time: string) {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/**
 * Checks the itinerary for conflicts a person would want to know about: journeys that overlap,
 * nights booked at two hotels, and trip nights with no stay. Journey times are local and their time
 * zones aren't stored yet, so overlap is only checked between journeys leaving the same day.
 */
export function verifyItinerary(trip: Trip): Issue[] {
  const issues: Issue[] = [];
  const journeys = [...trip.flights].sort((a, b) => `${a.plannedDate} ${a.departureTime}`.localeCompare(`${b.plannedDate} ${b.departureTime}`));
  for (let index = 1; index < journeys.length; index++) {
    const previous = journeys[index - 1];
    const next = journeys[index];
    if (previous.arrivalDate !== next.plannedDate || previous.plannedDate !== previous.arrivalDate) continue;
    const arrives = clock(previous.arrivalTime);
    const departs = clock(next.departureTime);
    if (arrives == null || departs == null) continue;
    const label = (journey: typeof next) => [journey.airline, journey.flightNumber].filter(Boolean).join(" ") || `${journey.departureAirport}→${journey.arrivalAirport}`;
    if (departs < arrives) {
      issues.push({ severity: "error", code: "journey_overlap", message: `${label(next)} leaves before ${label(previous)} arrives on ${next.plannedDate}.` });
    } else if (departs - arrives < 60 && previous.arrivalAirport === next.departureAirport) {
      issues.push({ severity: "warning", code: "tight_connection", message: `Only ${departs - arrives} minutes between ${label(previous)} and ${label(next)} at ${next.departureAirport}.` });
    }
  }

  const booked = trip.hotels.filter((stay) => stay.status !== "shortlisted");
  const nightOwner = new Map<string, string>();
  for (const stay of booked) {
    for (const night of nightsOf(stay.startDate, stay.endDate)) {
      const other = nightOwner.get(night);
      if (other && other !== stay.name) {
        issues.push({ severity: "warning", code: "double_booked_night", message: `${night} is booked at both ${other} and ${stay.name}.` });
      }
      nightOwner.set(night, stay.name);
    }
  }

  const { start, end } = tripDates(trip);
  if (start && end && booked.length) {
    // The last trip day is the day you leave, so it needs no bed.
    const uncovered = nightsOf(start, end).slice(0, -1).filter((night) => !nightOwner.has(night));
    if (uncovered.length) {
      issues.push({ severity: "warning", code: "uncovered_nights", message: `No stay booked for ${uncovered.length === 1 ? uncovered[0] : `${uncovered.length} nights (${uncovered[0]} to ${uncovered.at(-1)})`}.` });
    }
  }
  return issues;
}

export function hasErrors(issues: Issue[]) {
  return issues.some((issue) => issue.severity === "error");
}
