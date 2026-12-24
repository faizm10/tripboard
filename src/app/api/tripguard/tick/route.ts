import { getDatabase } from "@/lib/db";
import { authBaseUrl } from "@/lib/env";
import { notifyIncidents } from "@/lib/notify/dispatch";
import { emailChannel } from "@/lib/notify/email";
import { pushChannel } from "@/lib/notify/push";
import { photonChannel } from "@/lib/notify/photon";
import { runTripGuardTick } from "@/lib/tripguard/check";
import { runConditionChecks } from "@/lib/tripguard/conditions";
import { draftRecoveryPlan } from "@/lib/recovery/draft";
import { runDailyBriefs } from "@/lib/brief/run";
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
  const conditions = await runConditionChecks({ db }).catch((error: unknown) => {
    console.error("TripGuard condition checks failed", error);
    return { watched: 0, checked: 0, failed: 1, created: [], resolved: 0 };
  });
  let plans = 0;
  for (const incident of result.created) {
    const plan = await draftRecoveryPlan(db, provider, incident).catch((error: unknown) => {
      console.error("Couldn't draft a recovery plan", error);
      return null;
    });
    if (plan) plans += 1;
  }
  const origin = authBaseUrl() ?? new URL(request.url).origin;
  const channels = [pushChannel(db), photonChannel(db), emailChannel()];
  const delivered = await notifyIncidents(db, [...result.created, ...conditions.created], channels, origin);
  const briefs = await runDailyBriefs({ db, channels, origin }).catch((error: unknown) => {
    console.error("Daily briefs failed", error);
    return { trips: 0, sent: 0 };
  });
  const summary = { provider: provider?.name ?? null, watched: result.watched, checked: result.checked, failed: result.failed, created: result.created.length, resolved: result.resolved, conditions: { watched: conditions.watched, checked: conditions.checked, failed: conditions.failed, created: conditions.created.length, resolved: conditions.resolved }, plans, notified: delivered, briefs, ms: Date.now() - started };
  console.info("TripGuard tick", summary);
  return Response.json(summary);
}

export const GET = tick;
export const POST = tick;
