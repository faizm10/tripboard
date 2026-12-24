import { bestArrival, bestDeparture, minutesBetween, type FlightStatus } from "./providers/flight-status";

export type Severity = "info" | "warning" | "critical";

/** A problem found by a rule. The fingerprint is stable for the same problem, so it is stored and announced once. */
export type Detected = {
  kind: "cancelled" | "diverted" | "delay" | "gate_change" | "connection_risk" | "weather" | "advisory";
  severity: Severity;
  fingerprint: string;
  title: string;
  detail: string;
  subjectKey: string;
  impact: Record<string, unknown>;
};

export type ConnectionTarget = { refId: string; label: string; departureAirport: string; departure: string };

const bucket = (minutes: number, size: number) => Math.floor(minutes / size) * size;

function clock(iso: string | undefined, timeZone?: string) {
  if (!iso) return "unknown";
  return new Intl.DateTimeFormat("en", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: timeZone ?? "UTC" }).format(new Date(iso)) + (timeZone ? "" : " UTC");
}

/**
 * Rules for one journey's latest status. Delays alert again only when they grow by another
 * 30 minutes, and a connection alert repeats only when the slack drops by another 15 minutes.
 */
export function detectFlightIssues({
  refId,
  label,
  status,
  previous,
  next,
  minConnectionMinutes = 60,
  arrivalTimeZone,
}: {
  refId: string;
  label: string;
  status: FlightStatus;
  previous?: FlightStatus | null;
  next?: ConnectionTarget | null;
  minConnectionMinutes?: number;
  arrivalTimeZone?: string;
}): Detected[] {
  const subjectKey = `journey:${refId}`;
  const found: Detected[] = [];
  if (status.status === "cancelled") {
    found.push({ kind: "cancelled", severity: "critical", fingerprint: `${subjectKey}:cancelled`, title: `${label} is cancelled`, detail: "The airline has cancelled this flight. Contact them to rebook, and check the recovery options before you call.", subjectKey, impact: { status: status.status } });
    return found;
  }
  if (status.status === "diverted") {
    found.push({ kind: "diverted", severity: "critical", fingerprint: `${subjectKey}:diverted`, title: `${label} was diverted${status.diversionAirport ? ` to ${status.diversionAirport}` : ""}`, detail: "Your arrival airport changed. Onward plans may need to move.", subjectKey, impact: { diversionAirport: status.diversionAirport } });
  }

  const delay = minutesBetween(status.scheduledDeparture, status.actualDeparture ?? status.estimatedDeparture);
  if (delay != null && delay >= 30) {
    const step = bucket(delay, 30);
    found.push({
      kind: "delay",
      severity: delay >= 120 ? "critical" : "warning",
      fingerprint: `${subjectKey}:delay:${step}`,
      title: `${label} is delayed ${delay >= 90 ? `${Math.round(delay / 6) / 10} hours` : `${delay} minutes`}`,
      detail: `Now leaving around ${clock(bestDeparture(status))}, landing around ${clock(bestArrival(status), arrivalTimeZone)}.`,
      subjectKey,
      impact: { delayMinutes: delay, estimatedDeparture: bestDeparture(status), estimatedArrival: bestArrival(status) },
    });
  }

  if (previous?.departureGate && status.departureGate && previous.departureGate !== status.departureGate && status.status !== "departed" && status.status !== "landed") {
    found.push({ kind: "gate_change", severity: "info", fingerprint: `${subjectKey}:gate:${status.departureGate}`, title: `${label} now leaves from gate ${status.departureGate}`, detail: `It was gate ${previous.departureGate}.`, subjectKey, impact: { gate: status.departureGate, previousGate: previous.departureGate } });
  }

  const arrival = bestArrival(status);
  const arrivalAirport = status.diversionAirport ?? status.destination;
  if (next && arrival && arrivalAirport && arrivalAirport === next.departureAirport) {
    const slack = minutesBetween(arrival, next.departure);
    if (slack != null && slack < minConnectionMinutes) {
      found.push({
        kind: "connection_risk",
        severity: slack < 30 ? "critical" : "warning",
        fingerprint: `${subjectKey}:connection:${next.refId}:${bucket(slack, 15)}`,
        title: slack < 0 ? `You'll miss ${next.label}` : `Tight connection to ${next.label}`,
        detail: slack < 0
          ? `${label} now lands after ${next.label} leaves ${next.departureAirport}.`
          : `Only ${slack} minutes between landing and ${next.label} leaving ${next.departureAirport}. Most airports need at least ${minConnectionMinutes}.`,
        subjectKey,
        impact: { slackMinutes: slack, nextRefId: next.refId },
      });
    }
  }
  return found;
}

/** Kinds that go away on their own when a later check comes back clean. */
export const SELF_RESOLVING: Detected["kind"][] = ["delay", "connection_risk", "gate_change", "weather", "advisory"];
