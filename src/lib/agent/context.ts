import { describeTrip } from "@/lib/assistant/context";
import type { Trip } from "@/lib/types";
import { verifyGroup } from "./group-checks";
import { verifyItinerary } from "./verify";

/**
 * The shared trip state every agent reads, rendered as compact text inside a character budget
 * (roughly four characters per token). The revision travels with it, so whatever the agent
 * proposes can be checked against the trip it actually saw.
 */
export type TripContext = { revision: number; text: string; truncated: boolean };

export const DEFAULT_CONTEXT_CHARS = 24_000;

export function tripContext(trip: Trip, { maxChars = DEFAULT_CONTEXT_CHARS }: { maxChars?: number } = {}): TripContext {
  const revision = trip.revision ?? 0;
  const sections = [`Trip revision: ${revision}`, describeTrip(trip)];
  const issues = [...verifyItinerary(trip), ...verifyGroup(trip)];
  if (issues.length) sections.push(["Itinerary checks:", ...issues.map((issue) => `- ${issue.severity}: ${issue.message}`)].join("\n"));
  const text = sections.join("\n\n");
  if (text.length <= maxChars) return { revision, text, truncated: false };
  const marker = "\n(…trip details cut to fit; ask for a specific day for more)";
  return { revision, text: text.slice(0, Math.max(0, maxChars - marker.length)) + marker, truncated: true };
}
