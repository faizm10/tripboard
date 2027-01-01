import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { getDatabase } from "@/lib/db";
import { authUsers } from "@/lib/db/auth-schema";
import { tripCalendarFeeds, tripMembers } from "@/lib/db/schema";
import type { TripViewer } from "@/lib/types";

type Database = NonNullable<ReturnType<typeof getDatabase>>;

export const newFeedToken = () => randomBytes(24).toString("hex");

export const feedPath = (token: string) => `/api/calendar/${token}.ics`;

/** The token in the last part of a feed address, or null when it can't be one of ours. */
export function feedTokenFrom(file: string) {
  return /^([0-9a-f]{48})\.ics$/.exec(file)?.[1] ?? null;
}

/**
 * Whose link this is and for which trip. Membership and the account are read on every fetch, so
 * leaving the trip or a suspension cuts the calendar off without anyone touching the link.
 */
export async function feedOwner(db: Database, token: string): Promise<{ tripId: string; viewer: TripViewer } | null> {
  const [row] = await db
    .select({ tripId: tripCalendarFeeds.tripId, userId: authUsers.id, name: authUsers.name, email: authUsers.email, image: authUsers.image, banned: authUsers.banned })
    .from(tripCalendarFeeds)
    .innerJoin(tripMembers, and(eq(tripMembers.tripId, tripCalendarFeeds.tripId), eq(tripMembers.userId, tripCalendarFeeds.userId)))
    // Account ids are uuids, but the app's own tables hold them as text.
    .innerJoin(authUsers, eq(sql`${authUsers.id}::text`, tripCalendarFeeds.userId))
    .where(eq(tripCalendarFeeds.token, token))
    .limit(1);
  if (!row || row.banned) return null;
  return { tripId: row.tripId, viewer: { id: row.userId, name: row.name, email: row.email, image: row.image } };
}
