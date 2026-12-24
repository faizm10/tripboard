import { parseWebhook } from "@photon-ai/api/2026-07-01";
import { eq } from "drizzle-orm";
import { getDatabase } from "@/lib/db";
import { messagingLinks } from "@/lib/db/schema";
import { photonClient, photonConfig } from "@/lib/notify/photon";

/**
 * Photon webhook. The first text from a linked number activates the link (Photon's shared lines may only
 * message people who wrote first) and records the space to reply in. "STOP" unlinks.
 */
export async function POST(request: Request) {
  const config = photonConfig();
  const db = getDatabase();
  if (!config?.webhookSecret || !db) return Response.json({ error: "iMessage isn't set up." }, { status: 503 });
  const body = await request.text();
  let event;
  try {
    event = parseWebhook(body, request.headers, { secret: config.webhookSecret });
  } catch {
    return Response.json({ error: "Signature didn't verify." }, { status: 400 });
  }
  if (event.unknown || event.type !== "message.received" || event.source !== "imessage.photon") return Response.json({ ok: true });

  const message = event.data.object;
  // Snapshots of unknown platforms type their fields as unknown; read only strings.
  const sender = message.sentBy as { handle?: unknown; id?: unknown };
  if (typeof sender.handle !== "string" || typeof sender.id !== "string") return Response.json({ ok: true });
  const handle = sender.handle.toLowerCase();
  const [link] = await db.select().from(messagingLinks).where(eq(messagingLinks.handle, handle)).limit(1);
  if (!link) return Response.json({ ok: true });

  const text = message.content && "text" in message.content && typeof message.content.text === "string" ? message.content.text.trim() : "";
  const client = photonClient(config.token);
  const reply = async (agentId: string, words: string) => {
    await client.projects.sendMessage({ path: { projectId: config.projectId }, body: { senderId: agentId, spaceId: message.space.id, content: { type: "text", format: "plain", text: words } }, headers: { idempotencyKey: `reply:${event.id}` } }).catch((error: unknown) => console.warn("Photon reply failed", error));
  };
  const receiver = message.receivedBy as { id?: unknown } | undefined;
  const agentId = typeof receiver?.id === "string" ? receiver.id : link.agentId;

  if (/^stop$/i.test(text)) {
    await db.delete(messagingLinks).where(eq(messagingLinks.userId, link.userId));
    if (agentId) await reply(agentId, "You won't get TripGuard alerts here any more. Turn them back on from your Tripboard account.");
    return Response.json({ ok: true });
  }
  if (link.status === "pending" && agentId) {
    await db.update(messagingLinks).set({ status: "active", photonUserId: sender.id, agentId, spaceId: message.space.id, activatedAt: new Date() }).where(eq(messagingLinks.userId, link.userId));
    await reply(agentId, "You're set. TripGuard will text you here when something changes on your trips. Reply STOP to turn this off.");
  }
  return Response.json({ ok: true });
}
