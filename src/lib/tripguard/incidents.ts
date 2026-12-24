import { and, eq, inArray, lte } from "drizzle-orm";
import type { getDatabase } from "@/lib/db";
import { tripActivity, tripguardIncidents, tripguardMonitors } from "@/lib/db/schema";
import { bumpTripRevision } from "@/lib/trip-revision";

type Database = NonNullable<ReturnType<typeof getDatabase>>;

export type Severity = "info" | "warning" | "critical";

/** A problem found by a rule. The fingerprint is stable for the same problem, so it is stored and announced once. */
export type Detected = {
  kind: "weather" | "advisory";
  severity: Severity;
  fingerprint: string;
  title: string;
  detail: string;
  subjectKey: string;
  impact: Record<string, unknown>;
};

export type NewIncident = { id: string; tripId: string; detected: Detected };

/** Kinds that go away on their own when a later check comes back clean. */
export const SELF_RESOLVING: Detected["kind"][] = ["weather", "advisory"];

/** Stores new problems once (by fingerprint) and closes self-resolving ones the latest check no longer sees. */
export async function recordIncidents(db: Database, tripId: string, monitorId: string, subjectKey: string, detected: Detected[], now: Date) {
  const created: NewIncident[] = [];
  for (const issue of detected) {
    const [row] = await db
      .insert(tripguardIncidents)
      .values({ tripId, monitorId, kind: issue.kind, severity: issue.severity, fingerprint: issue.fingerprint, title: issue.title, detail: issue.detail, subjectKey: issue.subjectKey, impact: issue.impact, detectedAt: now })
      .onConflictDoNothing()
      .returning({ id: tripguardIncidents.id });
    if (row) created.push({ id: row.id, tripId, detected: issue });
  }
  const open = await db
    .select({ id: tripguardIncidents.id, kind: tripguardIncidents.kind, fingerprint: tripguardIncidents.fingerprint })
    .from(tripguardIncidents)
    .where(and(eq(tripguardIncidents.tripId, tripId), eq(tripguardIncidents.subjectKey, subjectKey), eq(tripguardIncidents.status, "open")));
  const current = new Set(detected.map((issue) => issue.fingerprint));
  const stale = open.filter((incident) => SELF_RESOLVING.includes(incident.kind as Detected["kind"]) && !current.has(incident.fingerprint)).map((incident) => incident.id);
  if (stale.length) await db.update(tripguardIncidents).set({ status: "resolved", resolvedAt: now }).where(inArray(tripguardIncidents.id, stale));
  return { created, resolved: stale.length };
}

/** Posts a line to the trip's activity and moves its revision so open workspaces refresh. */
export async function announce(db: Database, tripId: string, summary: string) {
  await bumpTripRevision(db, tripId);
  try {
    await db.insert(tripActivity).values({ tripId, actorId: "tripguard", actorName: "TripGuard", summary: summary.slice(0, 200) });
  } catch (error) {
    console.warn("Couldn't record TripGuard activity", error);
  }
}

/** Claims a due monitor so overlapping runs don't check it twice. */
export async function claim(db: Database, id: string, now: Date) {
  const [row] = await db
    .update(tripguardMonitors)
    .set({ nextCheckAt: new Date(now.getTime() + 10 * 60_000) })
    .where(and(eq(tripguardMonitors.id, id), lte(tripguardMonitors.nextCheckAt, now)))
    .returning({ id: tripguardMonitors.id });
  return Boolean(row);
}
