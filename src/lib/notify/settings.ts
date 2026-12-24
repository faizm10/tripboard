import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDatabase } from "@/lib/db";
import { notificationSettings } from "@/lib/db/schema";

export const notificationSettingsSchema = z.object({ email: z.boolean(), push: z.boolean(), minSeverity: z.enum(["info", "warning", "critical"]), dailyBrief: z.boolean().default(true) });

export type NotificationSettings = z.infer<typeof notificationSettingsSchema>;

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = { email: true, push: true, minSeverity: "warning", dailyBrief: true };

/** A person's TripGuard alert settings, or the defaults when they never changed them. */
export async function getNotificationSettings(userId: string): Promise<NotificationSettings> {
  const db = getDatabase();
  if (!db) return DEFAULT_NOTIFICATION_SETTINGS;
  try {
    const [row] = await db.select().from(notificationSettings).where(eq(notificationSettings.userId, userId)).limit(1);
    return row ? { email: row.email, push: row.push, minSeverity: row.minSeverity, dailyBrief: row.dailyBrief } : DEFAULT_NOTIFICATION_SETTINGS;
  } catch {
    return DEFAULT_NOTIFICATION_SETTINGS;
  }
}
