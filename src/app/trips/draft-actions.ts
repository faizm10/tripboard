"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { decideDraft, reopenDraft } from "@/lib/connect/drafts";
import { requireSignedIn, requireTripMember, runTripAction } from "@/lib/trip-action-core";

const draftSchema = z.object({ tripId: z.uuid(), draftId: z.uuid() });

async function memberDraft(tripId: string, draftId: string) {
  const values = draftSchema.parse({ tripId, draftId });
  const viewer = await requireSignedIn();
  const { db } = await requireTripMember(values.tripId, viewer.id);
  return { db, ...values, userId: viewer.id };
}

/** Marks a draft as applied before its changes are saved, so nobody else can apply it as well. */
export async function claimTripDraft(tripId: string, draftId: string) {
  return runTripAction(async () => {
    const { db, ...draft } = await memberDraft(tripId, draftId);
    if (!(await decideDraft(db, { ...draft, status: "applied" }))) throw new Error("Someone already dealt with this draft. Refresh to see the latest.");
  });
}

export async function reopenTripDraft(tripId: string, draftId: string) {
  return runTripAction(async () => {
    const { db, ...draft } = await memberDraft(tripId, draftId);
    await reopenDraft(db, draft);
  });
}

export async function dismissTripDraft(tripId: string, draftId: string) {
  return runTripAction(async () => {
    const { db, ...draft } = await memberDraft(tripId, draftId);
    await decideDraft(db, { ...draft, status: "dismissed" });
    revalidatePath(`/trips/${draft.tripId}`);
  });
}
