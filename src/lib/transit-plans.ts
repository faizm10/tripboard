import type { TransitOption } from "@/lib/transit-routes";
import type { TransitPlan } from "@/lib/types";

/** Saved rides between day-plan stops: ordering, matching to stop pairs, and the note text the editor writes. */

export function orderedTransitPlans(plans: TransitPlan[], stops: { id: string }[]) {
  const stopOrder = new Map(stops.map((stop, index) => [stop.id, index]));
  const rank = (id: string) => stopOrder.get(id) ?? stops.length;
  return plans.toSorted((left, right) => rank(left.from.id) - rank(right.from.id) || rank(left.to.id) - rank(right.to.id));
}

/** The ride that belongs in the gap after each stop, plus any other rides that leave that stop. */
export function transitLegs(stops: { id: string }[], plans: TransitPlan[]) {
  const ordered = orderedTransitPlans(plans, stops);
  return stops.slice(0, -1).map((stop, index) => {
    const next = stops[index + 1];
    const leaving = ordered.filter((plan) => plan.from.id === stop.id);
    return {
      fromId: stop.id,
      toId: next.id,
      direct: leaving.find((plan) => plan.to.id === next.id) ?? null,
      other: leaving.filter((plan) => plan.to.id !== next.id),
    };
  });
}

/** Google's localized "9:05 AM" or "21:05" as the editor's 24-hour "HH:MM". */
export function toTimeInput(text?: string) {
  const match = text?.trim().match(/^(\d{1,2}):(\d{2})\s*([AaPp])?\.?[Mm]?\.?$/);
  if (!match) return "";
  let hours = Number(match[1]);
  const meridiem = match[3]?.toLowerCase();
  if (meridiem === "p" && hours < 12) hours += 12;
  if (meridiem === "a" && hours === 12) hours = 0;
  return hours > 23 ? "" : `${String(hours).padStart(2, "0")}:${match[2]}`;
}

/** A short line for the ride note, e.g. "Line 2 → Shinkansen · 32 min". */
export function transitOptionNote(option: TransitOption) {
  const lines = option.steps.flatMap((step) => step.kind === "ride" ? [step.line] : []);
  return `${lines.join(" → ")} · ${option.minutes} min`;
}
