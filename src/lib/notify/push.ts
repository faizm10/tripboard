import { eq } from "drizzle-orm";
import webpush from "web-push";
import type { getDatabase } from "@/lib/db";
import { pushSubscriptions } from "@/lib/db/schema";
import { envValue } from "@/lib/env";
import type { MessagingChannel } from "./message";

type Database = NonNullable<ReturnType<typeof getDatabase>>;

export function vapidPublicKey() {
  return envValue("VAPID_PUBLIC_KEY") ?? null;
}

/** Web Push to every device a person enabled. Subscriptions the browser has revoked (404/410) are removed. */
export function pushChannel(db: Database): MessagingChannel {
  const publicKey = vapidPublicKey();
  const privateKey = envValue("VAPID_PRIVATE_KEY");
  const subject = envValue("VAPID_SUBJECT") ?? "mailto:tripguard@tripboard.app";
  const ready = Boolean(publicKey && privateKey);
  if (ready) webpush.setVapidDetails(subject, publicKey!, privateKey!);
  return {
    name: "push",
    available: () => ready,
    async send(recipient, message) {
      if (!ready) return { sent: false, reason: "Push isn't set up." };
      const devices = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, recipient.userId));
      if (!devices.length) return { sent: false, reason: "No devices." };
      const payload = JSON.stringify({ title: message.title, body: message.body, url: message.url, tag: message.tag, severity: message.severity });
      let sent = 0;
      for (const device of devices) {
        try {
          await webpush.sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, payload, { TTL: 6 * 3600, urgency: message.severity === "critical" ? "high" : "normal", timeout: 10_000 });
          sent += 1;
          await db.update(pushSubscriptions).set({ lastSuccessAt: new Date() }).where(eq(pushSubscriptions.id, device.id));
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, device.id));
          else console.warn("Web Push failed", status ?? error);
        }
      }
      return sent ? { sent: true } : { sent: false, reason: "No device accepted it." };
    },
  };
}
