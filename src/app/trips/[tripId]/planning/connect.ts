"use server";
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getViewer } from "@/lib/auth";
import { getDatabase } from "@/lib/db";
import { planningConnections as connections } from "@/lib/db/schema";
import { memberTrip } from "@/lib/planning/store";
import { hashToken } from "@/lib/planning/connections";

export async function connect(tripId: string, create: boolean) {
  const viewer = await getViewer(),
    db = getDatabase();
  if (
    !viewer ||
    viewer.demo ||
    viewer.restricted ||
    !db ||
    !z.uuid().safeParse(tripId).success ||
    !(await memberTrip(tripId, viewer.id))
  )
    throw Error("Access denied");
  const userId = viewer.id;
  if (!create) {
    await db.delete(connections).where(and(eq(connections.tripId, tripId), eq(connections.userId, userId)));
    return "";
  }
  const token = "tb_" + randomBytes(32).toString("hex");
  const fields = { tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 30 * 86400000) };
  await db
    .insert(connections)
    .values({ tripId, userId, ...fields })
    .onConflictDoUpdate({ target: [connections.tripId, connections.userId], set: fields });
  return token;
}
