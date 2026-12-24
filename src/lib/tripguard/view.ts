import type { RecoveryOption } from "@/lib/recovery/options";
import type { RightsNote } from "@/lib/recovery/rights";
import type { FlightMonitorState } from "./check";

export type TripGuardIncident = {
  id: string;
  kind: string;
  severity: "info" | "warning" | "critical";
  title: string;
  detail: string;
  subjectKey: string;
  status: "open" | "resolved" | "dismissed";
  detectedAt: string;
  /** Options TripGuard drafted for this disruption, if any. */
  recovery?: RecoveryPlanView | null;
  /** What the passenger is owed under the rules that cover the flight. */
  rights?: RightsNote[];
};

export type RecoveryPlanView = { id: string; status: "ready" | "applied" | "dismissed"; summary: string; options: RecoveryOption[]; appliedOptionId: string | null };

/** One line of "what TripGuard checked": the last look at a subject and when the next one is due. */
export type TripGuardCheck = {
  subjectKey: string;
  kind: "flight" | "weather" | "advisory";
  lastCheckedAt: string | null;
  nextCheckAt: string | null;
  lastError: string | null;
  summary: string | null;
  /** City or country name for weather and advisory checks. */
  label?: string;
};

export type TripGuardView = { enabled: boolean; incidents: TripGuardIncident[]; checks: TripGuardCheck[] };

const SEVERITY_RANK = { critical: 0, warning: 1, info: 2 } as const;

/** Open problems first, worst first, newest first; then the recently closed ones. */
export function sortIncidents(incidents: TripGuardIncident[]) {
  return [...incidents].sort((left, right) =>
    Number(left.status !== "open") - Number(right.status !== "open")
    || SEVERITY_RANK[left.severity] - SEVERITY_RANK[right.severity]
    || right.detectedAt.localeCompare(left.detectedAt));
}

export function openIncidents(view: TripGuardView | undefined) {
  return sortIncidents((view?.incidents ?? []).filter((incident) => incident.status === "open"));
}

/** A short line for the last flight status TripGuard saw, e.g. "Delayed · gate D41 · via FlightAware". */
export function describeFlightState(state: unknown): string | null {
  const status = (state as FlightMonitorState | null)?.status;
  if (!status) return null;
  const label = { scheduled: "On schedule", delayed: "Delayed", departed: "Departed", landed: "Landed", cancelled: "Cancelled", diverted: "Diverted", unknown: "Status unknown" }[status.status];
  return [label, status.departureGate ? `gate ${status.departureGate}` : "", `via ${status.source}`].filter(Boolean).join(" · ");
}

/** Label and summary for a weather or advisory monitor's saved state. */
export function describeConditionState(state: unknown) {
  const value = (state ?? {}) as { label?: string; summary?: string };
  return { label: value.label, summary: value.summary ?? null };
}

/** "in 12 min", "3 h ago": compact relative times for the checks list. */
export function relativeTime(iso: string | null, now: number) {
  if (!iso) return "";
  const minutes = Math.round((Date.parse(iso) - now) / 60_000);
  const size = Math.abs(minutes);
  const text = size < 1 ? "now" : size < 60 ? `${size} min` : size < 48 * 60 ? `${Math.round(size / 60)} h` : `${Math.round(size / 1440)} days`;
  if (text === "now") return "just now";
  return minutes > 0 ? `in ${text}` : `${text} ago`;
}
