"use server";

import { eq } from "drizzle-orm";
import { getDatabase } from "@/lib/db";
import { messagingLinks, notificationSettings } from "@/lib/db/schema";
import { e164, photonClient, photonConfig } from "@/lib/notify/photon";
import { notificationSettingsSchema } from "@/lib/notify/settings";
import { requireSignedIn, runTripAction } from "@/lib/trip-action-core";

export async function saveNotificationSettings(input: unknown) {
  return runTripAction(async () => {
    const viewer = await requireSignedIn();
    const settings = notificationSettingsSchema.parse(input);
    const db = getDatabase();
    if (!db) throw new Error("Saving isn't available right now.");
    await db
      .insert(notificationSettings)
      .values({ userId: viewer.id, ...settings })
      .onConflictDoUpdate({ target: notificationSettings.userId, set: { ...settings, updatedAt: new Date() } });
    return settings;
  });
}

/** Starts iMessage alerts: Photon assigns a shared line, and the person texts it once to finish. */
export async function linkImessage(phone: string) {
  return runTripAction(async () => {
    const viewer = await requireSignedIn();
    const config = photonConfig();
    const db = getDatabase();
    if (!config || !db) throw new Error("iMessage alerts aren't available on this Tripboard.");
    const handle = e164(phone);
    if (!handle) throw new Error("Enter your mobile number with its country code, like +1 416 555 0100.");
    const [taken] = await db.select({ userId: messagingLinks.userId }).from(messagingLinks).where(eq(messagingLinks.handle, handle)).limit(1);
    if (taken && taken.userId !== viewer.id) throw new Error("That number is already linked to another account.");
    const assignment = await photonClient(config.token).projects.platforms.imessage.assignments.create({
      path: { projectId: config.projectId },
      body: { handle, firstName: viewer.name?.trim().split(/\s+/)[0]?.slice(0, 100) || undefined },
      headers: { idempotencyKey: `link:${viewer.id}:${handle}` },
    });
    await db
      .insert(messagingLinks)
      .values({ userId: viewer.id, handle, assignmentId: assignment.id, assignedNumber: assignment.assignedPhoneNumber })
      .onConflictDoUpdate({ target: messagingLinks.userId, set: { handle, assignmentId: assignment.id, assignedNumber: assignment.assignedPhoneNumber, status: "pending", photonUserId: null, agentId: null, spaceId: null, activatedAt: null, createdAt: new Date() } });
    return { handle, assignedNumber: assignment.assignedPhoneNumber, status: "pending" as const };
  });
}

/** Stops iMessage alerts and gives the shared line seat back. */
export async function unlinkImessage() {
  return runTripAction(async () => {
    const viewer = await requireSignedIn();
    const db = getDatabase();
    if (!db) throw new Error("Saving isn't available right now.");
    const [link] = await db.delete(messagingLinks).where(eq(messagingLinks.userId, viewer.id)).returning();
    const config = photonConfig();
    if (link && config) {
      await photonClient(config.token).projects.platforms.imessage.assignments.release({ path: { projectId: config.projectId, assignmentId: link.assignmentId } }).catch((error: unknown) => console.warn("Couldn't release the Photon assignment", error));
    }
    return { unlinked: Boolean(link) };
  });
}
