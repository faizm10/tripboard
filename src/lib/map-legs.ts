import { toTimeInput, transitLegs, transitOptionNote } from "@/lib/transit-plans";
import type { TransitOption, TransitPathSegment } from "@/lib/transit-routes";
import type { RouteStop, TransitPlan, TravelMode } from "@/lib/types";

/**
 * The lines drawn between consecutive day-plan stops. Each leg says how you get from one stop to the
 * next: a planned ride in its line's colour, the street route for the chosen travel mode, or a faint
 * dashed line while nothing is planned.
 */

export type LegKind = "ride" | "walk" | "walking" | "cycling" | "driving" | "unplanned";
export type LegStyle = "solid" | "dashed" | "dotted";
export type LegProperties = {
  /** Which gap this belongs to, e.g. "0" for stop 1 → stop 2. A ride can draw several pieces for one leg. */
  leg: string;
  kind: LegKind;
  style: LegStyle;
  color: string;
  /** What the line is for, e.g. "Line 2 · 18 min" or "Walk · 12 min". */
  label: string;
  /** "Louvre → Café de Flore". */
  title: string;
  /** Only one piece per leg carries the on-map label. */
  labelled: boolean;
};
export type LegFeature = { type: "Feature"; properties: LegProperties; geometry: { type: "LineString"; coordinates: [number, number][] } };
export type LegCollection = { type: "FeatureCollection"; features: LegFeature[] };

/** The street route through every stop, as the directions API returns it. */
export type StreetRoute = { coordinates: [number, number][]; waypoints: [number, number][]; legSeconds: number[] };

export const LEG_INK = "#111111";
export const LEG_MUTED = "#8a8f98";
const MODES: Record<TravelMode, { style: LegStyle; verb: string }> = {
  walking: { style: "dotted", verb: "Walk" },
  cycling: { style: "dashed", verb: "Cycle" },
  driving: { style: "solid", verb: "Drive" },
};

/** Google's line colours are "#rrggbb"; anything else falls back to ink. */
export function safeColor(color?: string) {
  return color && /^#[0-9a-f]{6}$/i.test(color) ? color : LEG_INK;
}

export function minutesLabel(seconds: number) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
}

/** A short label for a saved ride: the editor's "Line 2 → Line 4 · 32 min" note, or "Ride · 10:40". */
export function rideLabel(plan: TransitPlan) {
  const note = plan.note.trim();
  if (note && note.length <= 40) return note;
  const first = note.split(" · ")[0]?.trim();
  if (first && first.length <= 30) return plan.departureTime ? `${first} · ${plan.departureTime}` : first;
  return plan.departureTime ? `Ride · ${plan.departureTime}` : "Ride";
}

/** The live option that matches a saved ride: the same note, else the same departure, else the first. */
export function pickRideOption(options: TransitOption[], plan: TransitPlan) {
  return options.find((option) => transitOptionNote(option) === plan.note)
    ?? (plan.departureTime ? options.find((option) => toTimeInput(option.departs) === plan.departureTime) : undefined)
    ?? options[0]
    ?? null;
}

const squaredDistance = ([ax, ay]: [number, number], [bx, by]: [number, number]) => (ax - bx) ** 2 + (ay - by) ** 2;

/** Cuts one route line into the pieces between consecutive waypoints, walking forward so loops stay in order. */
export function splitAtWaypoints(line: [number, number][], waypoints: [number, number][]) {
  if (line.length < 2 || waypoints.length < 2) return [];
  const cuts: number[] = [];
  let from = 0;
  for (const waypoint of waypoints) {
    let best = from;
    for (let index = from; index < line.length; index += 1) {
      if (squaredDistance(line[index], waypoint) < squaredDistance(line[best], waypoint)) best = index;
    }
    cuts.push(best);
    from = best;
  }
  return cuts.slice(0, -1).map((start, index) => {
    const piece = line.slice(start, cuts[index + 1] + 1);
    return piece.length >= 2 ? piece : [waypoints[index], waypoints[index + 1]];
  });
}

const feature = (properties: LegProperties, coordinates: [number, number][]): LegFeature => ({ type: "Feature", properties, geometry: { type: "LineString", coordinates } });
const samePlace = (left: RouteStop, right: RouteStop) => left.coordinates[0] === right.coordinates[0] && left.coordinates[1] === right.coordinates[1];

/**
 * One leg per gap between consecutive stops. A saved ride wins; otherwise the chosen travel mode
 * (straight until its street route arrives); otherwise a faint "not planned yet" line.
 */
export function buildMapLegs({ stops, rides, ridePaths, mode, street }: {
  stops: RouteStop[];
  rides: TransitPlan[];
  ridePaths?: ReadonlyMap<string, TransitPathSegment[]>;
  mode?: TravelMode | null;
  street?: StreetRoute | null;
}): LegCollection {
  const features: LegFeature[] = [];
  const gaps = transitLegs(stops, rides);
  const streetPieces = mode && street && street.waypoints.length === stops.length ? splitAtWaypoints(street.coordinates, street.waypoints) : null;
  gaps.forEach((gap, index) => {
    const from = stops[index];
    const to = stops[index + 1];
    if (samePlace(from, to)) return;
    const base = { leg: String(index), title: `${from.name} → ${to.name}` };
    const straight: [number, number][] = [from.coordinates, to.coordinates];
    if (gap.direct) {
      const label = rideLabel(gap.direct);
      const path = ridePaths?.get(gap.direct.id) ?? [];
      if (!path.length) {
        features.push(feature({ ...base, kind: "ride", style: "solid", color: LEG_INK, label, labelled: true }, straight));
        return;
      }
      const labelledIndex = Math.max(0, path.findIndex((segment) => segment.kind === "ride"));
      path.forEach((segment, segmentIndex) => {
        const ride = segment.kind === "ride";
        features.push(feature({ ...base, kind: ride ? "ride" : "walk", style: ride ? "solid" : "dotted", color: ride ? safeColor(segment.color) : LEG_MUTED, label, labelled: segmentIndex === labelledIndex }, segment.coordinates));
      });
      return;
    }
    if (mode) {
      const { style, verb } = MODES[mode];
      const seconds = streetPieces ? street?.legSeconds[index] ?? Number.NaN : Number.NaN;
      const label = Number.isFinite(seconds) ? `${verb} · ${minutesLabel(seconds)}` : verb;
      const piece = streetPieces?.[index];
      features.push(feature({ ...base, kind: mode, style, color: LEG_INK, label, labelled: true }, piece && piece.length >= 2 ? piece : straight));
      return;
    }
    features.push(feature({ ...base, kind: "unplanned", style: "dashed", color: LEG_MUTED, label: "No ride planned yet", labelled: false }, straight));
  });
  return { type: "FeatureCollection", features };
}
