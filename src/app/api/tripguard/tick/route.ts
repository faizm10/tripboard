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
import { featureEnabled } from "@/lib/flags";
import { flightStatusProvider } from "@/lib/tripguard/providers/flight-status";
import { scheduleAuthorized } from "@/lib/tripguard/schedule-auth";

export const maxDuration = 300;

async function tick(request: Request) {
  if (!scheduleAuthorized(request)) return new Response("Unauthorized", { status: 401 });
  const db = getDatabase();
  if (!db) return Response.json({ error: "No database configured." }, { status: 503 });
  const provider = await flightStatusProvider();
  const started = Date.now();
  const empty = { watched: 0, checked: 0, failed: 0, created: [], resolved: 0 };
  const result = featureEnabled("tripguard_flights") ? await runTripGuardTick({ db, provider }) : empty;
  const conditions = featureEnabled("tripguard_conditions") ? await runConditionChecks({ db }).catch((error: unknown) => {
    console.error("TripGuard condition checks failed", error);
    return { ...empty, failed: 1 };
  }) : empty;
  let plans = 0;
  for (const incident of featureEnabled("tripguard_recovery") ? result.created : []) {
    const plan = await draftRecoveryPlan(db, provider, incident).catch((error: unknown) => {
      console.error("Couldn't draft a recovery plan", error);
      return null;
    });
    if (plan) plans += 1;
  }
  const origin = authBaseUrl() ?? new URL(request.url).origin;
  const channels = [pushChannel(db), photonChannel(db), emailChannel()];
  const delivered = featureEnabled("tripguard_notifications") ? await notifyIncidents(db, [...result.created, ...conditions.created], channels, origin) : { sent: 0, skipped: 0, failed: 0 };
  const briefs = featureEnabled("tripguard_briefs") && featureEnabled("tripguard_notifications") ? await runDailyBriefs({ db, channels, origin }).catch((error: unknown) => {
    console.error("Daily briefs failed", error);
    return { trips: 0, sent: 0 };
  }) : { trips: 0, sent: 0 };
  const summary = { provider: provider?.name ?? null, watched: result.watched, checked: result.checked, failed: result.failed, created: result.created.length, resolved: result.resolved, conditions: { watched: conditions.watched, checked: conditions.checked, failed: conditions.failed, created: conditions.created.length, resolved: conditions.resolved }, plans, notified: delivered, briefs, ms: Date.now() - started };
  console.info("TripGuard tick", summary);
  return Response.json(summary);
}

export const GET = tick;
export const POST = tick;
