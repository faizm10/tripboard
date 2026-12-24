"use server";

import { getDatabase } from "@/lib/db";
import { notificationSettings } from "@/lib/db/schema";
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
