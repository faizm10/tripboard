import { getDatabase } from "@/lib/db";
import { authBaseUrl } from "@/lib/env";
import { notifyIncidents } from "@/lib/notify/dispatch";
import { emailChannel } from "@/lib/notify/email";
import { pushChannel } from "@/lib/notify/push";
import { photonChannel } from "@/lib/notify/photon";
import { runConditionChecks } from "@/lib/tripguard/conditions";
import { runDailyBriefs } from "@/lib/brief/run";
import { featureEnabled } from "@/lib/flags";
import { scheduleAuthorized } from "@/lib/tripguard/schedule-auth";

export const maxDuration = 300;

async function tick(request: Request) {
  if (!scheduleAuthorized(request)) return new Response("Unauthorized", { status: 401 });
  const db = getDatabase();
  if (!db) return Response.json({ error: "No database configured." }, { status: 503 });
  const started = Date.now();
  const empty = { watched: 0, checked: 0, failed: 0, created: [], resolved: 0 };
  const conditions = featureEnabled("tripguard_conditions") ? await runConditionChecks({ db }).catch((error: unknown) => {
    console.error("TripGuard condition checks failed", error);
    return { ...empty, failed: 1 };
  }) : empty;
  const origin = authBaseUrl() ?? new URL(request.url).origin;
  const channels = [pushChannel(db), photonChannel(db), emailChannel()];
  const delivered = featureEnabled("tripguard_notifications") ? await notifyIncidents(db, conditions.created, channels, origin) : { sent: 0, skipped: 0, failed: 0 };
  const briefs = featureEnabled("tripguard_briefs") && featureEnabled("tripguard_notifications") ? await runDailyBriefs({ db, channels, origin }).catch((error: unknown) => {
    console.error("Daily briefs failed", error);
    return { trips: 0, sent: 0 };
  }) : { trips: 0, sent: 0 };
  const summary = { conditions: { watched: conditions.watched, checked: conditions.checked, failed: conditions.failed, created: conditions.created.length, resolved: conditions.resolved }, notified: delivered, briefs, ms: Date.now() - started };
  console.info("TripGuard tick", summary);
  return Response.json(summary);
}

export const GET = tick;
export const POST = tick;
