import { and, eq, sql } from "drizzle-orm";
import type { getDatabase } from "@/lib/db";
import { tripMembers, trips } from "@/lib/db/schema";

type Database = NonNullable<ReturnType<typeof getDatabase>>;

/**
 * Moves the trip to its next revision after a saved change. Open boards poll the number, so a
 * bump is how collaborators learn something changed. A failure (for example before the revision
 * migration runs) is logged and never blocks the save it follows.
 */
export async function bumpTripRevision(db: Database, tripId: string) {
  try {
    await db
      .update(trips)
      .set({ revision: sql`${trips.revision} + 1`, updatedAt: sql`now()` })
      .where(eq(trips.id, tripId));
  } catch (error) {
    console.warn("Couldn't bump the trip revision", error);
  }
}

/** The trip's current revision for a member, or null when they aren't one or the column is missing. */
export async function memberTripRevision(db: Database, tripId: string, userId: string): Promise<number | null> {
  try {
    const [row] = await db
      .select({ revision: trips.revision })
      .from(trips)
      .innerJoin(tripMembers, and(eq(tripMembers.tripId, trips.id), eq(tripMembers.userId, userId)))
      .where(eq(trips.id, tripId))
      .limit(1);
    return row ? row.revision : null;
  } catch {
    return null;
  }
}
