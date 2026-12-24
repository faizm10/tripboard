import type { ChangeOp } from "@/lib/agent/change-set";
import { verifyItinerary, type Issue } from "@/lib/agent/verify";
import type { Flight, HotelStay, Trip } from "@/lib/types";
import { flightIdent } from "@/lib/tripguard/flight-ident";
import type { ScheduledFlight } from "@/lib/tripguard/providers/flight-status";

/** One way out of a disruption. Rebooking options carry the itinerary edit; Tripboard never books on anyone's behalf. */
export type RecoveryOption = {
  id: string;
  kind: "rebook" | "keep" | "contact";
  title: string;
  detail: string;
  ops: ChangeOp[];
  issues: Issue[];
  source?: string;
};

export type RecoveryDraft = { summary: string; options: RecoveryOption[] };

/** A scheduled departure with its airport-local times already worked out. */
export type LocalDeparture = ScheduledFlight & { local: { plannedDate: string; departureTime: string; arrivalDate: string; arrivalTime: string } };

const label = (journey: Pick<Flight, "airline" | "flightNumber" | "departureAirport" | "arrivalAirport">) => [journey.airline, journey.flightNumber].filter(Boolean).join(" ") || `${journey.departureAirport} → ${journey.arrivalAirport}`;

/** Journey checks for the itinerary after an edit (hotels are checked separately, below). */
export function journeyIssues(flights: Flight[]) {
  return verifyItinerary({ flights, hotels: [], places: [], startDate: null, endDate: null } as unknown as Trip);
}

/** Applies the journey edits in a set of ops to a copy of the flights. */
export function withOps(flights: Flight[], ops: ChangeOp[]) {
  return flights.map((flight) => {
    const op = ops.find((candidate): candidate is Extract<ChangeOp, { op: "update_journey" }> => candidate.op === "update_journey" && candidate.journeyId === flight.id);
    return op ? { ...flight, airline: op.airline, flightNumber: op.flightNumber, plannedDate: op.plannedDate, arrivalDate: op.arrivalDate, departureTime: op.departureTime, arrivalTime: op.arrivalTime } : flight;
  });
}

/**
 * The next journey from the airport a rebooked journey lands at. Both times are local to that airport, so
 * they compare directly, overnight arrivals included (the general verifier only checks same-day pairs).
 */
export function onwardIssues(edited: Flight, flights: Flight[]): Issue[] {
  const lands = `${edited.arrivalDate}T${edited.arrivalTime}`;
  const next = flights
    .filter((flight) => flight.id !== edited.id && flight.departureAirport.trim().toUpperCase() === edited.arrivalAirport.trim().toUpperCase() && `${flight.plannedDate}T${flight.departureTime}` >= `${edited.plannedDate}T${edited.departureTime}`)
    .sort((left, right) => `${left.plannedDate}T${left.departureTime}`.localeCompare(`${right.plannedDate}T${right.departureTime}`))[0];
  if (!next) return [];
  const gap = (Date.parse(`${next.plannedDate}T${next.departureTime}:00Z`) - Date.parse(`${lands}:00Z`)) / 60_000;
  if (gap < 0) return [{ severity: "error", code: "misses_onward", message: `You'd land after ${label(next)} leaves ${next.departureAirport}, so it would need changing too.` }];
  if (gap < 60) return [{ severity: "warning", code: "tight_onward", message: `Only ${gap} minutes to make ${label(next)}.` }];
  return [];
}

/** A booked hotel that starts the day the journey was due to arrive, when the new arrival is a day later. */
function lateForHotel(journey: Flight, newArrivalDate: string, hotels: HotelStay[]): Issue[] {
  if (newArrivalDate <= journey.arrivalDate) return [];
  return hotels
    .filter((stay) => stay.status !== "shortlisted" && stay.startDate === journey.arrivalDate)
    .map((stay) => ({ severity: "warning" as const, code: "late_check_in", message: `You'd reach ${stay.name} a day late. Ask them to hold the room so it isn't released as a no-show.` }));
}

/**
 * Options for a cancelled, diverted, badly delayed or at-risk journey: up to three later flights on the
 * same route (checked against the rest of the itinerary), plus what to do without changing anything.
 */
export function draftRecoveryOptions({ kind, journey, flights, hotels, departures }: {
  kind: string;
  journey: Flight;
  flights: Flight[];
  hotels: HotelStay[];
  departures: LocalDeparture[];
}): RecoveryDraft {
  const name = label(journey);
  const current = flightIdent(journey.airline, journey.flightNumber);
  const rebook = departures
    .filter((departure) => departure.ident !== current)
    .slice(0, 3)
    .map((departure, index): RecoveryOption => {
      // Keep the airline's name when it's the same carrier; otherwise show the new carrier's code.
      const carrier = departure.ident.slice(0, 2);
      const airline = current?.startsWith(carrier) ? journey.airline : carrier;
      const op: ChangeOp = { op: "update_journey", journeyId: journey.id, airline, flightNumber: departure.ident, plannedDate: departure.local.plannedDate, arrivalDate: departure.local.arrivalDate, departureTime: departure.local.departureTime, arrivalTime: departure.local.arrivalTime };
      const edited = withOps(flights, [op]);
      const issues = [...onwardIssues(edited.find((flight) => flight.id === journey.id)!, edited), ...journeyIssues(edited).filter((issue) => issue.code !== "journey_overlap" && issue.code !== "tight_connection"), ...lateForHotel(journey, departure.local.arrivalDate, hotels)];
      return {
        id: `rebook-${index + 1}`,
        kind: "rebook",
        title: `${departure.ident} at ${departure.local.departureTime}${departure.local.plannedDate !== journey.plannedDate ? ` on ${departure.local.plannedDate}` : ""}`,
        detail: `Lands ${departure.local.arrivalTime}${departure.local.arrivalDate !== departure.local.plannedDate ? ` on ${departure.local.arrivalDate}` : ""}. Ask the airline to move you onto it (often free after a cancellation or long delay), then apply it here to update the trip.`,
        ops: [op],
        issues,
        source: departure.source,
      };
    });

  const contact: RecoveryOption = kind === "connection_risk"
    ? { id: "contact", kind: "contact", title: "Ask the airline to protect your connection", detail: `If both flights are on one booking, the airline must rebook you if you miss the connection. Tell the crew or agent on ${name} you have a tight connection.`, ops: [], issues: [] }
    : { id: "contact", kind: "contact", title: "Contact the airline", detail: "Use the airline's app or desk to rebook or ask for a refund. Have your booking reference ready.", ops: [], issues: [] };
  const keep: RecoveryOption = { id: "keep", kind: "keep", title: "Keep the plan as it is", detail: "TripGuard keeps watching and tells you if anything changes.", ops: [], issues: [] };

  const summary = kind === "cancelled"
    ? `${name} is cancelled. ${rebook.length ? `TripGuard found ${rebook.length} later flight${rebook.length === 1 ? "" : "s"} on the same route.` : "TripGuard couldn't find a later flight on the same route; ask the airline."}`
    : kind === "diverted"
      ? `${name} was diverted. Check with the airline how they'll get you to ${journey.arrivalAirport}.`
      : kind === "connection_risk"
        ? `Your connection after ${name} is at risk.${rebook.length ? " Here are later flights in case you miss it." : ""}`
        : `${name} is badly delayed.${rebook.length ? " Here are later flights if you'd rather switch." : ""}`;

  return { summary, options: kind === "cancelled" || kind === "diverted" ? [...rebook, contact] : [...rebook, contact, keep] };
}

/** Disruptions worth drafting a plan for. */
export function needsRecovery(kind: string, severity: string) {
  return kind === "cancelled" || kind === "diverted" || (kind === "connection_risk" && severity === "critical") || (kind === "delay" && severity === "critical");
}
