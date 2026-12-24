import { z } from "zod";
import type { ProposedChanges } from "@/lib/assistant/tools";

const isoDate = z.iso.date();

/**
 * One edit an agent wants to make to the trip. Agents never write directly: they produce a change
 * set, a person (or an approval rule) accepts it, and the existing server actions apply it.
 */
export const changeOpSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("add_place"),
    fsqPlaceId: z.string().min(1),
    name: z.string().min(1).max(200),
    plannedDate: isoDate.nullable(),
    note: z.string().max(300).default(""),
  }),
  z.object({ op: z.literal("add_day_note"), plannedDate: isoDate, note: z.string().min(1).max(500) }),
  z.object({
    op: z.literal("update_journey"),
    journeyId: z.uuid(),
    airline: z.string().max(80),
    flightNumber: z.string().max(20),
    plannedDate: isoDate,
    arrivalDate: isoDate,
    departureTime: z.string().regex(/^\d{2}:\d{2}$/),
    arrivalTime: z.string().regex(/^\d{2}:\d{2}$/),
  }),
  z.object({ op: z.literal("append_agenda"), markdown: z.string().min(1).max(6000) }),
  z.object({
    op: z.literal("add_expense"),
    title: z.string().min(1).max(80),
    amountCents: z.int().positive(),
    currency: z.string().regex(/^[A-Z]{3}$/).nullable(),
    paidBy: z.string().max(40).nullable(),
    spentOn: isoDate.nullable(),
  }),
]);
export type ChangeOp = z.infer<typeof changeOpSchema>;

export const changeSetSchema = z.object({
  id: z.uuid(),
  tripId: z.string().min(1),
  /** The trip revision the agent read. Applying against a newer revision means re-checking first. */
  baseRevision: z.int().nonnegative(),
  summary: z.string().max(200),
  ops: z.array(changeOpSchema).max(100),
});
export type ChangeSet = z.infer<typeof changeSetSchema>;

/** The assistant's existing draft shape, as a change set. */
export function changeSetFromProposal(
  proposal: ProposedChanges,
  { id = crypto.randomUUID(), tripId, baseRevision }: { id?: string; tripId: string; baseRevision: number },
): ChangeSet {
  const ops: ChangeOp[] = [
    ...proposal.places.map((place) => ({
      op: "add_place" as const,
      fsqPlaceId: place.fsqPlaceId,
      name: place.name,
      plannedDate: place.plannedDate ?? null,
      note: place.note,
    })),
    ...proposal.dayNotes.map((item) => ({ op: "add_day_note" as const, plannedDate: item.day, note: item.note })),
    ...(proposal.agenda ? [{ op: "append_agenda" as const, markdown: proposal.agenda }] : []),
    ...proposal.expenses.map((item) => ({
      op: "add_expense" as const,
      title: item.title,
      amountCents: item.amountCents,
      currency: item.currency,
      paidBy: item.paidBy,
      spentOn: item.day,
    })),
  ];
  return changeSetSchema.parse({ id, tripId, baseRevision, summary: proposal.summary, ops });
}

/** Whether a change set read an older trip than the one it would land on. */
export function isStale(changeSet: Pick<ChangeSet, "baseRevision">, currentRevision: number) {
  return changeSet.baseRevision !== currentRevision;
}
