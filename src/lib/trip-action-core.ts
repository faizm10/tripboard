import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { and, eq } from "drizzle-orm";
import type { ActionResult } from "@/lib/action-result";
import { getViewer } from "@/lib/auth";
import { getDatabase } from "@/lib/db";
import { tripActivity, tripMembers } from "@/lib/db/schema";
import { bumpTripRevision } from "@/lib/trip-revision";

/**
 * Shared plumbing for server actions outside `app/trips/actions.ts`: who is asking, whether they
 * are on the trip, and how a change is announced to collaborators.
 */
export async function requireSignedIn() {
  const viewer = await getViewer();
  if (!viewer || viewer.restricted) throw new Error("Your account has been restricted.");
  if (viewer.demo) throw new Error("Sign in to save this.");
  return viewer;
}

export async function requireTripMember(tripId: string, userId: string) {
  const db = getDatabase();
  if (!db) throw new Error("Saving isn't available right now.");
  const [member] = await db
    .select({ role: tripMembers.role, displayName: tripMembers.displayName })
    .from(tripMembers)
    .where(and(eq(tripMembers.tripId, tripId), eq(tripMembers.userId, userId)))
    .limit(1);
  if (!member) throw new Error("You do not have access to this trip.");
  return { db, member };
}

/** Refreshes the trip, moves its revision and adds one activity line. Logging never blocks the save. */
export async function announceTripChange(tripId: string, actor: { id: string; name?: string | null }, summary: string) {
  revalidatePath("/trips");
  revalidatePath(`/trips/${tripId}`);
  const db = getDatabase();
  if (!db) return;
  await bumpTripRevision(db, tripId);
  try {
    await db.insert(tripActivity).values({ tripId, actorId: actor.id, actorName: actor.name?.trim() || "Someone", summary: summary.slice(0, 200) });
  } catch (error) {
    console.warn("Couldn't record trip activity", error);
  }
}

export function isMissingRelation(error: unknown) {
  const message = error instanceof Error ? `${error.message} ${error.cause ?? ""}` : String(error);
  return /relation .* does not exist|column .* does not exist/i.test(message);
}

function publicMessage(error: unknown) {
  if (error instanceof Error && error.name === "ZodError") return "Some of those details don’t look right. Check them and try again.";
  if (isMissingRelation(error)) return "This needs the latest database update before it can be saved.";
  if (error instanceof Error && error.constructor === Error && !error.cause && error.message) return error.message;
  return "Something went wrong saving that. Try again in a moment.";
}

/** Runs an action and returns a result instead of throwing, so the client sees the real reason. */
export async function runTripAction<T>(work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    unstable_rethrow(error);
    console.error(error);
    return { ok: false, error: publicMessage(error) };
  }
}
