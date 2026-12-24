"use server";

import { z } from "zod";
import { getDatabase } from "@/lib/db";
import { travelerProfiles, tripPreferences } from "@/lib/db/schema";
import { preferencesSchema, uniqueTags } from "@/lib/preferences";
import { announceTripChange, requireSignedIn, requireTripMember, runTripAction } from "@/lib/trip-action-core";

const savePreferencesSchema = z.object({
  tripId: z.uuid(),
  preferences: preferencesSchema,
  /** Also keep these as the person's defaults for future trips. */
  saveAsDefault: z.boolean().default(false),
});

async function saveMyPreferencesAction(input: unknown) {
  const viewer = await requireSignedIn();
  const data = savePreferencesSchema.parse(input);
  const { db } = await requireTripMember(data.tripId, viewer.id);
  const preferences = { ...data.preferences, diet: uniqueTags(data.preferences.diet), interests: uniqueTags(data.preferences.interests) };
  const now = new Date();
  await db
    .insert(tripPreferences)
    .values({ tripId: data.tripId, userId: viewer.id, preferences, updatedAt: now })
    .onConflictDoUpdate({ target: [tripPreferences.tripId, tripPreferences.userId], set: { preferences, updatedAt: now } });
  if (data.saveAsDefault) {
    await getDatabase()!
      .insert(travelerProfiles)
      .values({ userId: viewer.id, preferences, updatedAt: now })
      .onConflictDoUpdate({ target: travelerProfiles.userId, set: { preferences, updatedAt: now } });
  }
  await announceTripChange(data.tripId, viewer, "updated their travel preferences");
  return { preferences };
}

export async function saveMyPreferences(input: unknown) {
  return runTripAction(() => saveMyPreferencesAction(input));
}
