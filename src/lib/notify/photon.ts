import { Photon } from "@photon-ai/api/2026-07-01";
import { eq } from "drizzle-orm";
import type { getDatabase } from "@/lib/db";
import { messagingLinks } from "@/lib/db/schema";
import { envValue } from "@/lib/env";
import type { MessagingChannel, OutgoingMessage } from "./message";

type Database = NonNullable<ReturnType<typeof getDatabase>>;

/** Photon is on when a project API key (pho_sk_…), its project id and the webhook signing secret are set. */
export function photonConfig() {
  const token = envValue("PHOTON_API_TOKEN");
  const projectId = envValue("PHOTON_PROJECT_ID");
  const webhookSecret = envValue("PHOTON_WEBHOOK_SECRET");
  return token && projectId ? { token, projectId, webhookSecret: webhookSecret ?? null } : null;
}

export function photonClient(token: string) {
  return new Photon({ headers: { Authorization: `Bearer ${token}` } });
}

/** An E.164 phone number from what people type: "+1 (416) 555-0100" → "+14165550100". */
export function e164(value: string) {
  const digits = value.replace(/[^\d+]/g, "");
  const normalized = digits.startsWith("+") ? `+${digits.slice(1).replace(/\+/g, "")}` : digits.length === 10 ? `+1${digits}` : digits.length === 11 && digits.startsWith("1") ? `+${digits}` : "";
  return /^\+[1-9]\d{7,14}$/.test(normalized) ? normalized : null;
}

/** One message as plain text for iMessage: title, body and link, kept short. */
export function messageText(message: OutgoingMessage) {
  return [message.title, message.body, message.url].filter(Boolean).join("\n\n").slice(0, 1500);
}

/** iMessage alerts through Photon, for people who finished linking their number. */
export function photonChannel(db: Database): MessagingChannel {
  const config = photonConfig();
  const client = config ? photonClient(config.token) : null;
  return {
    name: "message",
    available: () => Boolean(config),
    async send(recipient, message) {
      if (!config || !client) return { sent: false, reason: "iMessage isn't set up." };
      const [link] = await db.select().from(messagingLinks).where(eq(messagingLinks.userId, recipient.userId)).limit(1);
      if (!link || link.status !== "active" || !link.agentId || !link.spaceId) return { sent: false, reason: "No linked iMessage." };
      await client.projects.sendMessage({
        path: { projectId: config.projectId },
        body: { senderId: link.agentId, spaceId: link.spaceId, content: { type: "text", format: "plain", text: messageText(message) } },
        headers: { idempotencyKey: `${message.tag}:${recipient.userId}`.slice(0, 200) },
      });
      return { sent: true };
    },
  };
}
