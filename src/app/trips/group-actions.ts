"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDatabase } from "@/lib/db";
import { travelerProfiles, tripBookingDetails, tripguardIncidents, tripChoiceVotes, tripDecisions, tripFlights, tripHotels, tripPlaces, tripPreferences } from "@/lib/db/schema";
import { saveBookingDetailsSchema } from "@/lib/booking-details";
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

const toggleVoteSchema = z.object({ tripId: z.uuid(), placeId: z.uuid() });

async function toggleChoiceVoteAction(input: unknown) {
  const viewer = await requireSignedIn();
  const data = toggleVoteSchema.parse(input);
  const { db, member } = await requireTripMember(data.tripId, viewer.id);
  const [place] = await db
    .select({ name: tripPlaces.name, dayStopType: tripPlaces.dayStopType })
    .from(tripPlaces)
    .where(and(eq(tripPlaces.id, data.placeId), eq(tripPlaces.tripId, data.tripId)))
    .limit(1);
  if (!place) throw new Error("That place isn't on this trip any more.");
  if (place.dayStopType !== "pick-one") throw new Error("You can only vote on Pick one options.");
  const removed = await db
    .delete(tripChoiceVotes)
    .where(and(eq(tripChoiceVotes.placeId, data.placeId), eq(tripChoiceVotes.userId, viewer.id)))
    .returning({ placeId: tripChoiceVotes.placeId });
  const voted = !removed.length;
  if (voted) await db.insert(tripChoiceVotes).values({ tripId: data.tripId, placeId: data.placeId, userId: viewer.id }).onConflictDoNothing();
  await announceTripChange(data.tripId, { id: viewer.id, name: viewer.name || member.displayName }, voted ? `voted for ${place.name}` : `took back their vote for ${place.name}`);
  return { voted };
}

export async function toggleChoiceVote(input: unknown) {
  return runTripAction(() => toggleChoiceVoteAction(input));
}

const addDecisionSchema = z.object({ tripId: z.uuid(), text: z.string().trim().min(3).max(240) });
const removeDecisionSchema = z.object({ tripId: z.uuid(), decisionId: z.uuid() });

async function addDecisionAction(input: unknown) {
  const viewer = await requireSignedIn();
  const data = addDecisionSchema.parse(input);
  const { db, member } = await requireTripMember(data.tripId, viewer.id);
  const name = viewer.name || member.displayName;
  const [saved] = await db
    .insert(tripDecisions)
    .values({ tripId: data.tripId, text: data.text, createdBy: viewer.id, createdByName: name })
    .returning({ id: tripDecisions.id, createdAt: tripDecisions.createdAt });
  await announceTripChange(data.tripId, { id: viewer.id, name }, `noted a group decision: ${data.text}`);
  return { decision: { id: saved.id, text: data.text, createdBy: viewer.id, createdByName: name, createdAt: saved.createdAt.toISOString() } };
}

/** Whoever noted a decision, or the trip owner, can take it back. */
async function removeDecisionAction(input: unknown) {
  const viewer = await requireSignedIn();
  const data = removeDecisionSchema.parse(input);
  const { db, member } = await requireTripMember(data.tripId, viewer.id);
  const [decision] = await db
    .select({ text: tripDecisions.text, createdBy: tripDecisions.createdBy })
    .from(tripDecisions)
    .where(and(eq(tripDecisions.id, data.decisionId), eq(tripDecisions.tripId, data.tripId)))
    .limit(1);
  if (!decision) throw new Error("That decision was already removed.");
  if (decision.createdBy !== viewer.id && member.role !== "owner") throw new Error("Only the person who noted it or the trip owner can remove it.");
  await db.delete(tripDecisions).where(eq(tripDecisions.id, data.decisionId));
  await announceTripChange(data.tripId, { id: viewer.id, name: viewer.name || member.displayName }, `reopened a group decision: ${decision.text}`);
  return { removed: data.decisionId };
}

export async function addDecision(input: unknown) {
  return runTripAction(() => addDecisionAction(input));
}

export async function removeDecision(input: unknown) {
  return runTripAction(() => removeDecisionAction(input));
}

async function saveBookingDetailsAction(input: unknown) {
  const viewer = await requireSignedIn();
  const data = saveBookingDetailsSchema.parse(input);
  const { db, member } = await requireTripMember(data.tripId, viewer.id);
  const table = data.kind === "journey" ? tripFlights : tripHotels;
  const [booking] = await db.select({ id: table.id }).from(table).where(and(eq(table.id, data.refId), eq(table.tripId, data.tripId))).limit(1);
  if (!booking) throw new Error("That booking isn't on this trip any more.");
  const values = { confirmationCode: data.confirmationCode, travelerIds: data.travelerIds, monitored: data.monitored, updatedAt: new Date() };
  await db
    .insert(tripBookingDetails)
    .values({ tripId: data.tripId, kind: data.kind, refId: data.refId, source: data.source, ...values })
    .onConflictDoUpdate({ target: [tripBookingDetails.kind, tripBookingDetails.refId], set: values });
  await announceTripChange(data.tripId, { id: viewer.id, name: viewer.name || member.displayName }, `updated booking details${data.monitored ? "" : " and paused TripGuard for it"}`);
  return { details: { kind: data.kind, refId: data.refId, source: data.source, confirmationCode: data.confirmationCode, travelerIds: data.travelerIds, monitored: data.monitored } };
}

export async function saveBookingDetails(input: unknown) {
  return runTripAction(() => saveBookingDetailsAction(input));
}

async function dismissIncidentAction(tripId: string, incidentId: string) {
  const viewer = await requireSignedIn();
  const { db, member } = await requireTripMember(tripId, viewer.id);
  const [incident] = await db
    .update(tripguardIncidents)
    .set({ status: "dismissed", resolvedAt: new Date() })
    .where(and(eq(tripguardIncidents.id, incidentId), eq(tripguardIncidents.tripId, tripId), eq(tripguardIncidents.status, "open")))
    .returning({ title: tripguardIncidents.title });
  if (!incident) return { dismissed: false };
  await announceTripChange(tripId, { id: viewer.id, name: viewer.name || member.displayName }, `dismissed the TripGuard alert “${incident.title}”`);
  return { dismissed: true };
}

export async function dismissIncident(tripId: string, incidentId: string) {
  return runTripAction(() => dismissIncidentAction(tripId, incidentId));
}
