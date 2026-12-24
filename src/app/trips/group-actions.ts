"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDatabase } from "@/lib/db";
import { inboundMessages, recoveryPlans, tripDayNotes, tripguardMonitors, tripInboxes, travelerProfiles, tripBookingDetails, tripguardIncidents, tripChoiceVotes, tripDecisions, tripFlights, tripHotels, tripPlaces, tripPreferences } from "@/lib/db/schema";
import { saveBookingDetailsSchema } from "@/lib/booking-details";
import { inboxAddress, newInboxToken } from "@/lib/inbound/email";
import type { RecoveryOption } from "@/lib/recovery/options";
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

async function applyRecoveryAction(tripId: string, planId: string, optionId: string) {
  const viewer = await requireSignedIn();
  const { db, member } = await requireTripMember(tripId, viewer.id);
  const [plan] = await db.select().from(recoveryPlans).where(and(eq(recoveryPlans.id, planId), eq(recoveryPlans.tripId, tripId))).limit(1);
  if (!plan) throw new Error("That plan isn't on this trip.");
  if (plan.status !== "ready") throw new Error("Someone already decided on this plan.");
  const option = (plan.options as RecoveryOption[]).find((candidate) => candidate.id === optionId);
  if (!option || option.kind !== "rebook") throw new Error("That option can't be applied.");

  // Claim the decision first so two people can't apply different options at once.
  const [claimed] = await db
    .update(recoveryPlans)
    .set({ status: "applied", appliedOptionId: option.id, decidedBy: viewer.id, decidedAt: new Date() })
    .where(and(eq(recoveryPlans.id, planId), eq(recoveryPlans.status, "ready")))
    .returning({ id: recoveryPlans.id });
  if (!claimed) throw new Error("Someone already decided on this plan.");

  for (const op of option.ops) {
    if (op.op === "update_journey") {
      const [journey] = await db
        .update(tripFlights)
        .set({ airline: op.airline, flightNumber: op.flightNumber, plannedDate: op.plannedDate, arrivalDate: op.arrivalDate, departureTime: op.departureTime, arrivalTime: op.arrivalTime, updatedAt: new Date() })
        .where(and(eq(tripFlights.id, op.journeyId), eq(tripFlights.tripId, tripId)))
        .returning({ id: tripFlights.id });
      if (!journey) {
        await db.update(recoveryPlans).set({ status: "ready", appliedOptionId: null, decidedBy: null, decidedAt: null }).where(eq(recoveryPlans.id, planId));
        throw new Error("That journey was removed from the trip, so the plan no longer fits.");
      }
      // Watch the new flight from scratch on the next pass.
      await db.update(tripguardMonitors).set({ lastState: null, lastError: null, nextCheckAt: new Date() }).where(and(eq(tripguardMonitors.tripId, tripId), eq(tripguardMonitors.subjectKey, `journey:${op.journeyId}`)));
    } else if (op.op === "add_day_note") {
      await db.insert(tripDayNotes).values({ tripId, plannedDate: op.plannedDate, note: op.note, addedBy: viewer.id });
    }
  }
  await db.update(tripguardIncidents).set({ status: "resolved", resolvedAt: new Date() }).where(and(eq(tripguardIncidents.id, plan.incidentId), eq(tripguardIncidents.status, "open")));
  await announceTripChange(tripId, { id: viewer.id, name: viewer.name || member.displayName }, `switched to ${option.title} after a TripGuard alert`);
  return { applied: option.id };
}

/** Applies a rebooking option a person chose: updates the journey, closes the alert and tells the group. */
export async function applyRecoveryOption(tripId: string, planId: string, optionId: string) {
  return runTripAction(() => applyRecoveryAction(tripId, planId, optionId));
}

async function dismissRecoveryAction(tripId: string, planId: string) {
  const viewer = await requireSignedIn();
  const { db } = await requireTripMember(tripId, viewer.id);
  await db.update(recoveryPlans).set({ status: "dismissed", decidedBy: viewer.id, decidedAt: new Date() }).where(and(eq(recoveryPlans.id, planId), eq(recoveryPlans.tripId, tripId), eq(recoveryPlans.status, "ready")));
  return { dismissed: true };
}

export async function dismissRecoveryPlan(tripId: string, planId: string) {
  return runTripAction(() => dismissRecoveryAction(tripId, planId));
}
