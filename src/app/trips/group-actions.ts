"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDatabase } from "@/lib/db";
import { inboundMessages, tripCalendarFeeds, tripInboxes, travelerProfiles, tripBookingDetails, tripguardIncidents, tripChoiceVotes, tripDecisions, tripFlights, tripHotels, tripPlaces, tripPreferences } from "@/lib/db/schema";
import { saveBookingDetailsSchema } from "@/lib/booking-details";
import { feedPath, newFeedToken } from "@/lib/calendar-feed";
import { inboxAddress, newInboxToken } from "@/lib/inbound/email";
import { inboundDomain } from "@/lib/inbound/store";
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
  await announceTripChange(data.tripId, { id: viewer.id, name: viewer.name || member.displayName }, "updated booking details");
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

async function forwardingAddressAction(tripId: string, rotate: boolean) {
  const viewer = await requireSignedIn();
  const { db, member } = await requireTripMember(tripId, viewer.id);
  const domain = inboundDomain();
  if (!domain) throw new Error("Forwarding isn't set up for this Tripboard.");
  const [existing] = await db.select({ token: tripInboxes.token }).from(tripInboxes).where(eq(tripInboxes.tripId, tripId)).limit(1);
  if (existing && !rotate) return { address: inboxAddress(existing.token, domain) };
  const token = newInboxToken();
  await db.insert(tripInboxes).values({ tripId, token }).onConflictDoUpdate({ target: tripInboxes.tripId, set: { token, createdAt: new Date() } });
  if (rotate) await announceTripChange(tripId, { id: viewer.id, name: viewer.name || member.displayName }, "made a new forwarding address for bookings");
  return { address: inboxAddress(token, domain) };
}

/** The trip's forwarding address, created on first use. `rotate` retires the old one. */
export async function getForwardingAddress(tripId: string, rotate = false) {
  return runTripAction(() => forwardingAddressAction(tripId, rotate));
}

async function closeInboundAction(tripId: string, messageId: string, status: "imported" | "dismissed") {
  const viewer = await requireSignedIn();
  const { db } = await requireTripMember(tripId, viewer.id);
  await db.update(inboundMessages).set({ status }).where(and(eq(inboundMessages.id, messageId), eq(inboundMessages.tripId, tripId)));
  return { status };
}

/** Marks a forwarded email as added to the trip or set aside, so it leaves the review list. */
export async function closeInboundMessage(tripId: string, messageId: string, status: "imported" | "dismissed") {
  return runTripAction(() => closeInboundAction(tripId, messageId, status));
}

async function calendarFeedAction(tripId: string, change: "read" | "replace" | "remove") {
  const viewer = await requireSignedIn();
  const { db } = await requireTripMember(z.uuid().parse(tripId), viewer.id);
  const mine = and(eq(tripCalendarFeeds.tripId, tripId), eq(tripCalendarFeeds.userId, viewer.id));
  if (change === "read") {
    const [feed] = await db.select({ token: tripCalendarFeeds.token }).from(tripCalendarFeeds).where(mine).limit(1);
    return { path: feed ? feedPath(feed.token) : null };
  }
  if (change === "remove") {
    await db.delete(tripCalendarFeeds).where(mine);
    return { path: null };
  }
  const token = newFeedToken();
  await db
    .insert(tripCalendarFeeds)
    .values({ tripId, userId: viewer.id, token })
    .onConflictDoUpdate({ target: [tripCalendarFeeds.tripId, tripCalendarFeeds.userId], set: { token, createdAt: new Date() } });
  return { path: feedPath(token) };
}

/** The signed-in person's own calendar link for this trip, or null if they haven't made one. */
export async function getCalendarFeed(tripId: string) {
  return runTripAction(() => calendarFeedAction(tripId, "read"));
}

/** Makes a calendar link. Any earlier link the person had for this trip stops working. */
export async function createCalendarFeed(tripId: string) {
  return runTripAction(() => calendarFeedAction(tripId, "replace"));
}

export async function removeCalendarFeed(tripId: string) {
  return runTripAction(() => calendarFeedAction(tripId, "remove"));
}
