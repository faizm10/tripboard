import { getDatabase } from "@/lib/db";
import { authBaseUrl } from "@/lib/env";
import { notifyIncidents } from "@/lib/notify/dispatch";
import { emailChannel } from "@/lib/notify/email";
import { pushChannel } from "@/lib/notify/push";
import { runTripGuardTick } from "@/lib/tripguard/check";
import { flightStatusProvider } from "@/lib/tripguard/providers/flight-status";
import { scheduleAuthorized } from "@/lib/tripguard/schedule-auth";

export const maxDuration = 300;

async function tick(request: Request) {
  if (!scheduleAuthorized(request)) return new Response("Unauthorized", { status: 401 });
  const db = getDatabase();
  if (!db) return Response.json({ error: "No database configured." }, { status: 503 });
  const provider = await flightStatusProvider();
  const started = Date.now();
  const result = await runTripGuardTick({ db, provider });
  const delivered = await notifyIncidents(db, result.created, [pushChannel(db), emailChannel()], authBaseUrl() ?? new URL(request.url).origin);
  const summary = { provider: provider?.name ?? null, watched: result.watched, checked: result.checked, failed: result.failed, created: result.created.length, resolved: result.resolved, notified: delivered, ms: Date.now() - started };
  console.info("TripGuard tick", summary);
  return Response.json(summary);
}

export const GET = tick;
export const POST = tick;
