import { and, eq, sql } from "drizzle-orm";
import { getDatabase } from "@/lib/db";
import { tripMembers, tripPlans, trips } from "@/lib/db/schema";
import { empty, treeSchema, type Board, type PlanNode } from "./plan";

export async function memberTrip(tripId: string, userId: string) {
  const db = getDatabase();
  if (!db) return;
  const [trip] = await db
    .select({
      id: trips.id,
      title: trips.title,
      destination: trips.destination,
      start: trips.startDate,
      end: trips.endDate,
    })
    .from(tripMembers)
    .innerJoin(trips, eq(tripMembers.tripId, trips.id))
    .where(and(eq(tripMembers.tripId, tripId), eq(tripMembers.userId, userId)));
  return trip;
}
export async function readBoard(tripId: string): Promise<Board> {
  const [row] = await getDatabase()!.select().from(tripPlans).where(eq(tripPlans.tripId, tripId));
  return row ? { nodes: treeSchema.parse(row.nodes), revision: row.revision, applied: row.applied } : empty;
}
export async function writeBoard(tripId: string, revision: number, nodes: PlanNode[]) {
  const db = getDatabase()!;
  const [saved] = await (revision === 0
    ? db.insert(tripPlans).values({ tripId, nodes, revision: 1 }).onConflictDoNothing().returning()
    : db
        .update(tripPlans)
        .set({ nodes, revision: sql`${tripPlans.revision}+1` })
        .where(and(eq(tripPlans.tripId, tripId), eq(tripPlans.revision, revision)))
        .returning());
  return saved ? { nodes, revision: saved.revision, applied: saved.applied } : null;
}
