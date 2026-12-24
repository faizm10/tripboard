import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getViewer } from "@/lib/auth";
import { getDatabase } from "@/lib/db";
import { pushSubscriptions } from "@/lib/db/schema";

const subscriptionSchema = z.object({
  endpoint: z.url().refine((value) => value.startsWith("https://"), "Push endpoints are HTTPS."),
  keys: z.object({ p256dh: z.string().min(16).max(200), auth: z.string().min(8).max(100) }),
});

async function signedIn() {
  const viewer = await getViewer();
  if (!viewer || viewer.restricted || viewer.demo) return null;
  return viewer;
}

/** Saves this browser's push subscription for the signed-in person. Re-subscribing moves it to them. */
export async function POST(request: Request) {
  const viewer = await signedIn();
  if (!viewer) return Response.json({ error: "Sign in to turn on alerts." }, { status: 401 });
  const db = getDatabase();
  if (!db) return Response.json({ error: "Saving isn't available right now." }, { status: 503 });
  const parsed = subscriptionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "That browser subscription doesn't look right." }, { status: 400 });
  const { endpoint, keys } = parsed.data;
  const userAgent = (request.headers.get("user-agent") ?? "").slice(0, 200);
  await db
    .insert(pushSubscriptions)
    .values({ userId: viewer.id, endpoint, p256dh: keys.p256dh, auth: keys.auth, userAgent })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId: viewer.id, p256dh: keys.p256dh, auth: keys.auth, userAgent } });
  return Response.json({ ok: true });
}

/** Forgets this browser's subscription. */
export async function DELETE(request: Request) {
  const viewer = await signedIn();
  if (!viewer) return Response.json({ error: "Sign in first." }, { status: 401 });
  const db = getDatabase();
  if (!db) return Response.json({ ok: true });
  const endpoint = z.object({ endpoint: z.string().max(2000) }).safeParse(await request.json().catch(() => null));
  if (!endpoint.success) return Response.json({ error: "Missing endpoint." }, { status: 400 });
  await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, endpoint.data.endpoint), eq(pushSubscriptions.userId, viewer.id)));
  return Response.json({ ok: true });
}
