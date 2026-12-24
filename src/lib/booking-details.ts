import { z } from "zod";

export type BookingKind = "journey" | "hotel";

export type BookingDetails = {
  kind: BookingKind;
  refId: string;
  confirmationCode: string;
  travelerIds: string[];
  source: "manual" | "paste" | "email";
  monitored: boolean;
};

/** Details keyed "journey:<id>" or "hotel:<id>", so the workspace can look one up in O(1). */
export type BookingDetailsMap = Record<string, BookingDetails>;

export const bookingKey = (kind: BookingKind, refId: string) => `${kind}:${refId}`;

export function defaultDetails(kind: BookingKind, refId: string): BookingDetails {
  return { kind, refId, confirmationCode: "", travelerIds: [], source: "manual", monitored: true };
}

export function detailsFor(map: BookingDetailsMap | undefined, kind: BookingKind, refId: string) {
  return map?.[bookingKey(kind, refId)] ?? defaultDetails(kind, refId);
}

/** Airline and hotel references: letters and digits, usually 5–8 characters; stored uppercase. */
export const confirmationCodeSchema = z
  .string()
  .trim()
  .max(40)
  .transform((value) => value.toUpperCase().replace(/\s+/g, ""))
  .refine((value) => value === "" || /^[A-Z0-9-]{3,40}$/.test(value), "Use letters and numbers for the confirmation code.");

export const saveBookingDetailsSchema = z.object({
  tripId: z.uuid(),
  kind: z.enum(["journey", "hotel"]),
  refId: z.uuid(),
  confirmationCode: confirmationCodeSchema.default(""),
  travelerIds: z.array(z.string().min(1).max(80)).max(40).default([]),
  monitored: z.boolean().default(true),
  source: z.enum(["manual", "paste", "email"]).default("manual"),
});

/** Extra facts an import knows about a booking, saved once the booking itself exists. */
export type BookingExtras = { confirmationCode: string; source: "paste" | "email" };

export function toDetailsMap(rows: BookingDetails[]): BookingDetailsMap {
  return Object.fromEntries(rows.map((row) => [bookingKey(row.kind, row.refId), row]));
}

/** Who is on a booking: the listed travellers, or everyone on the trip when nobody is listed. */
export function travelersOn(details: BookingDetails, memberIds: string[]) {
  const listed = details.travelerIds.filter((id) => memberIds.includes(id));
  return listed.length ? listed : memberIds;
}
