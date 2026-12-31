import { and, asc, count, eq, gt, inArray, lt } from "drizzle-orm";
import { changeSetFromProposal, isStale } from "@/lib/agent/change-set";
import { verifyChangeSet } from "@/lib/agent/verify";
import type { ProposedChanges } from "@/lib/assistant/tools";
import type { getDatabase } from "@/lib/db";
import { connectedAppPlaces, tripActivity, tripDrafts } from "@/lib/db/schema";
import type { PlaceSearchResult, Trip, TripViewer } from "@/lib/types";

type Database = NonNullable<ReturnType<typeof getDatabase>>;

export const MAX_WAITING_DRAFTS = 10;
const PLACE_MEMORY_MS = 24 * 60 * 60 * 1000;

export type TripDraft = {
  id: string;
  appName: string;
  sentBy: string;
  createdAt: string;
  /** The trip has changed since the app read it. */
  stale: boolean;
  changes: ProposedChanges;
};

/** Search results are kept for a day so a later call can use them by id, never from coordinates an app typed. */
export async function rememberPlaces(db: Database, userId: string, places: PlaceSearchResult[]) {
  await db.delete(connectedAppPlaces).where(and(eq(connectedAppPlaces.userId, userId), lt(connectedAppPlaces.foundAt, new Date(Date.now() - PLACE_MEMORY_MS))));
  const foundAt = new Date();
  for (const place of places) {
    await db
      .insert(connectedAppPlaces)
      .values({ userId, placeId: place.fsqPlaceId, place, foundAt })
      .onConflictDoUpdate({ target: [connectedAppPlaces.userId, connectedAppPlaces.placeId], set: { place, foundAt } });
  }
}

export async function recallPlaces(db: Database, userId: string, ids: string[]) {
  const known = new Map<string, PlaceSearchResult>();
  if (!ids.length) return known;
  const rows = await db
    .select({ placeId: connectedAppPlaces.placeId, place: connectedAppPlaces.place })
    .from(connectedAppPlaces)
    .where(and(eq(connectedAppPlaces.userId, userId), inArray(connectedAppPlaces.placeId, ids), gt(connectedAppPlaces.foundAt, new Date(Date.now() - PLACE_MEMORY_MS))));
  for (const row of rows) known.set(row.placeId, row.place as PlaceSearchResult);
  return known;
}

export function countChanges(changes: ProposedChanges) {
  return changes.places.filter((place) => !place.alreadyInTrip).length + changes.dayNotes.length + (changes.agenda ? 1 : 0) + changes.expenses.length;
}

/** Saves a draft for the trip's members to review, or returns null when too many are already waiting. */
export async function saveDraft(db: Database, { trip, viewer, clientId, appName, changes }: { trip: Trip; viewer: TripViewer; clientId: string; appName: string; changes: ProposedChanges }) {
  const [waiting] = await db
    .select({ total: count() })
    .from(tripDrafts)
    .where(and(eq(tripDrafts.tripId, trip.id), eq(tripDrafts.createdBy, viewer.id), eq(tripDrafts.status, "pending")));
  if (waiting.total >= MAX_WAITING_DRAFTS) return null;
  const sentBy = viewer.name?.trim() || "Someone";
  const [draft] = await db
    .insert(tripDrafts)
    .values({ tripId: trip.id, createdBy: viewer.id, createdByName: sentBy, appName, changes, baseRevision: trip.revision ?? 0 })
    .returning({ id: tripDrafts.id });
  // The app is the actor, so the person's own open board is told about it too. The trip itself hasn't changed, so its revision stays put.
  try {
    await db.insert(tripActivity).values({ tripId: trip.id, actorId: `app:${clientId}`, actorName: `${appName} for ${sentBy}`, summary: "sent a draft to review" });
  } catch (error) {
    console.warn("[connect] couldn't record the draft in the activity list", error);
  }
  return draft.id;
}

/** Checks a waiting draft against the trip as it is now, not as it was when the app read it. */
export function recheckDraft(trip: Trip, changes: ProposedChanges, baseRevision: number): { changes: ProposedChanges; stale: boolean } {
  const fresh: ProposedChanges = {
    ...changes,
    places: changes.places.map((place) => ({
      ...place,
      alreadyInTrip: trip.places.some((saved) => saved.fsqPlaceId === place.fsqPlaceId && (saved.plannedDate ?? null) === (place.plannedDate ?? null)),
    })),
  };
  delete fresh.issues;
  const issues = verifyChangeSet(trip, changeSetFromProposal(fresh, { tripId: trip.id, baseRevision }));
  if (issues.length) fresh.issues = issues;
  return { changes: fresh, stale: isStale({ baseRevision }, trip.revision ?? 0) };
}

/** Drafts waiting on a trip the caller has already been allowed to read. */
export async function loadTripDrafts(db: Database, trip: Trip): Promise<TripDraft[]> {
  try {
    const rows = await db.select().from(tripDrafts).where(and(eq(tripDrafts.tripId, trip.id), eq(tripDrafts.status, "pending"))).orderBy(asc(tripDrafts.createdAt)).limit(50);
    return rows.map((row) => ({
      id: row.id,
      appName: row.appName,
      sentBy: row.createdByName,
      createdAt: row.createdAt.toISOString(),
      ...recheckDraft(trip, row.changes as ProposedChanges, row.baseRevision),
    }));
  } catch (error) {
    // Drafts are an extra on the trip page: a missing migration or a bad row never takes the board down.
    console.warn("[connect] couldn't load drafts", error);
    return [];
  }
}

/** Takes a waiting draft. Only one person can win, so two members applying together can't add it twice. */
export async function decideDraft(db: Database, { tripId, draftId, userId, status }: { tripId: string; draftId: string; userId: string; status: "applied" | "dismissed" }) {
  const rows = await db
    .update(tripDrafts)
    .set({ status, decidedBy: userId, decidedAt: new Date() })
    .where(and(eq(tripDrafts.id, draftId), eq(tripDrafts.tripId, tripId), eq(tripDrafts.status, "pending")))
    .returning({ id: tripDrafts.id });
  return rows.length === 1;
}

/** Puts a draft back when none of it saved, for the person who took it and only straight afterwards. */
export async function reopenDraft(db: Database, { tripId, draftId, userId }: { tripId: string; draftId: string; userId: string }) {
  await db
    .update(tripDrafts)
    .set({ status: "pending", decidedBy: null, decidedAt: null })
    .where(and(eq(tripDrafts.id, draftId), eq(tripDrafts.tripId, tripId), eq(tripDrafts.status, "applied"), eq(tripDrafts.decidedBy, userId), gt(tripDrafts.decidedAt, new Date(Date.now() - 10 * 60_000))));
}
