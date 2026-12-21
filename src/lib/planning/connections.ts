import { createHash } from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import { getDatabase } from "@/lib/db";
import { planningConnections as connections, trips } from "@/lib/db/schema";
import { authUsers } from "@/lib/db/auth-schema";
export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
export async function connectedTrip(header: string | null) {
  const token = header?.match(/^Bearer (tb_[a-f0-9]{64})$/i)?.[1];
  if (!token) return;
  const db = getDatabase();
  if (!db) return;
  const [row] = await db
    .select({ tripId: connections.tripId, userId: connections.userId })
    .from(connections)
    .innerJoin(authUsers, eq(sql`${authUsers.id}::text`, connections.userId))
    .where(
      and(
        eq(connections.tokenHash, hashToken(token)),
        gt(connections.expiresAt, new Date()),
        eq(authUsers.banned, false),
      ),
    );
  return row;
}
export async function listConnections(userId: string) {
  const db = getDatabase();
  if (!db) return [];
  return db
    .select({ id: trips.id, title: trips.title, expires: connections.expiresAt })
    .from(connections)
    .innerJoin(trips, eq(trips.id, connections.tripId))
    .where(and(eq(connections.userId, userId), gt(connections.expiresAt, new Date())));
}
