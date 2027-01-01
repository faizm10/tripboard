import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import type { getDatabase } from "@/lib/db";
import { authUsers } from "@/lib/db/auth-schema";
import { inboundMessages, tripInboxes, tripMembers } from "@/lib/db/schema";
import { envValue } from "@/lib/env";
import type { ImportedBookings } from "@/lib/booking-import";
import { inboxAddress } from "./email";

type Database = NonNullable<ReturnType<typeof getDatabase>>;

export type InboundSummary = { id: string; fromAddress: string; subject: string; status: "received" | "ready" | "empty" | "rejected" | "failed"; found: ImportedBookings | null; error: string | null; receivedAt: string };
export type TripInbox = { address: string | null; available: boolean; messages: InboundSummary[] };

export const inboundDomain = () => envValue("INBOUND_EMAIL_DOMAIN")?.toLowerCase() ?? null;

/** Emails of everyone on the trip, so only members can forward bookings into it. */
export async function memberEmails(db: Database, tripId: string) {
  const rows = await db
    .select({ userId: tripMembers.userId, name: tripMembers.displayName, email: authUsers.email })
    .from(tripMembers)
    // Account ids are uuids, but trip members hold them as text, and Postgres won't compare the two.
    .innerJoin(authUsers, eq(sql`${authUsers.id}::text`, tripMembers.userId))
    .where(eq(tripMembers.tripId, tripId));
  return new Map(rows.map((row) => [row.email.toLowerCase(), row]));
}

/** The forwarding address and the emails waiting for review in the last month. */
export async function loadTripInbox(db: Database, tripId: string): Promise<TripInbox> {
  const domain = inboundDomain();
  if (!domain) return { address: null, available: false, messages: [] };
  const [inbox] = await db.select({ token: tripInboxes.token }).from(tripInboxes).where(eq(tripInboxes.tripId, tripId)).limit(1);
  const rows = await db
    .select({ id: inboundMessages.id, fromAddress: inboundMessages.fromAddress, subject: inboundMessages.subject, status: inboundMessages.status, found: inboundMessages.found, error: inboundMessages.error, receivedAt: inboundMessages.receivedAt })
    .from(inboundMessages)
    .where(and(eq(inboundMessages.tripId, tripId), inArray(inboundMessages.status, ["received", "ready", "empty", "rejected", "failed"]), gte(inboundMessages.receivedAt, new Date(Date.now() - 30 * 86_400_000))))
    .orderBy(desc(inboundMessages.receivedAt))
    .limit(20);
  return {
    address: inbox ? inboxAddress(inbox.token, domain) : null,
    available: true,
    messages: rows.map((row) => ({ ...row, status: row.status as InboundSummary["status"], found: (row.found ?? null) as ImportedBookings | null, receivedAt: row.receivedAt.toISOString() })),
  };
}
