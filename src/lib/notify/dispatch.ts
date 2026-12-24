import { and, eq, inArray } from "drizzle-orm";
import type { getDatabase } from "@/lib/db";
import { authUsers } from "@/lib/db/auth-schema";
import { notificationDeliveries, notificationSettings, tripMembers, trips } from "@/lib/db/schema";
import type { NewIncident } from "@/lib/tripguard/incidents";
import { DEFAULT_NOTIFICATION_SETTINGS, type NotificationSettings } from "./settings";
import { incidentMessage, meetsSeverity, type MessagingChannel, type Recipient } from "./message";

type Database = NonNullable<ReturnType<typeof getDatabase>>;

export type DispatchSummary = { sent: number; skipped: number; failed: number };

type Settings = NotificationSettings;
const DEFAULT_SETTINGS = DEFAULT_NOTIFICATION_SETTINGS;

/** Whether a person wants this channel at this severity. Messaging follows the push setting. */
export function wants(settings: Settings, channel: MessagingChannel["name"], severity: Settings["minSeverity"]) {
  if (!meetsSeverity(severity, settings.minSeverity)) return false;
  return channel === "email" ? settings.email : settings.push;
}

/**
 * Sends each new incident to everyone on its trip, once per person and channel. A delivery row is
 * claimed before sending, so a retried or overlapping run never sends the same alert twice.
 */
export async function notifyIncidents(db: Database, incidents: NewIncident[], channels: MessagingChannel[], origin: string): Promise<DispatchSummary> {
  const summary: DispatchSummary = { sent: 0, skipped: 0, failed: 0 };
  const live = channels.filter((channel) => channel.available());
  if (!incidents.length || !live.length) return summary;
  const tripIds = [...new Set(incidents.map((incident) => incident.tripId))];
  const [tripRows, members] = await Promise.all([
    db.select({ id: trips.id, title: trips.title }).from(trips).where(inArray(trips.id, tripIds)),
    db.select({ tripId: tripMembers.tripId, userId: tripMembers.userId, name: tripMembers.displayName }).from(tripMembers).where(inArray(tripMembers.tripId, tripIds)),
  ]);
  const userIds = [...new Set(members.map((member) => member.userId))];
  const [emails, settingsRows] = userIds.length
    ? await Promise.all([
      db.select({ id: authUsers.id, email: authUsers.email }).from(authUsers).where(inArray(authUsers.id, userIds)).catch(() => []),
      db.select().from(notificationSettings).where(inArray(notificationSettings.userId, userIds)),
    ])
    : [[], []];
  const emailOf = new Map(emails.map((row) => [String(row.id), row.email]));
  const settingsOf = new Map(settingsRows.map((row) => [row.userId, row as Settings]));
  const titleOf = new Map(tripRows.map((row) => [row.id, row.title]));

  for (const incident of incidents) {
    const message = incidentMessage(incident.detected, { id: incident.tripId, title: titleOf.get(incident.tripId) ?? "your trip" }, origin);
    for (const member of members.filter((candidate) => candidate.tripId === incident.tripId)) {
      const recipient: Recipient = { userId: member.userId, name: member.name, email: emailOf.get(member.userId) ?? null };
      const settings = settingsOf.get(member.userId) ?? DEFAULT_SETTINGS;
      for (const channel of live) {
        if (!wants(settings, channel.name, incident.detected.severity)) { summary.skipped += 1; continue; }
        const [claim] = await db
          .insert(notificationDeliveries)
          .values({ incidentId: incident.id, userId: member.userId, channel: channel.name })
          .onConflictDoNothing()
          .returning({ id: notificationDeliveries.id });
        if (!claim) continue;
        try {
          const outcome = await channel.send(recipient, message);
          await db.update(notificationDeliveries).set({ status: outcome.sent ? "sent" : "skipped", error: outcome.reason ?? null }).where(eq(notificationDeliveries.id, claim.id));
          if (outcome.sent) summary.sent += 1; else summary.skipped += 1;
        } catch (error) {
          summary.failed += 1;
          await db.update(notificationDeliveries).set({ status: "failed", error: error instanceof Error ? error.message.slice(0, 300) : "Failed" }).where(and(eq(notificationDeliveries.id, claim.id)));
        }
      }
    }
  }
  return summary;
}
