import { eq } from "drizzle-orm";
import { after } from "next/server";
import { ExtractUnavailableError, extractBookings } from "@/lib/booking-extract";
import { getDatabase } from "@/lib/db";
import { inboundMessages, tripInboxes, trips } from "@/lib/db/schema";
import { envValue } from "@/lib/env";
import { inboundAuthorized, inboxTokenFrom, parseInbound } from "@/lib/inbound/email";
import { inboundDomain, memberEmails } from "@/lib/inbound/store";
import { announce } from "@/lib/tripguard/incidents";
import { featureEnabled } from "@/lib/flags";

export const maxDuration = 120;

/**
 * Inbound email webhook (Postmark's JSON). Booking emails forwarded to a trip's address are read by
 * the extraction model after the response, and wait for a person on the trip to review them.
 */
export async function POST(request: Request) {
  if (!inboundAuthorized(request, envValue("INBOUND_EMAIL_SECRET"))) return new Response("Unauthorized", { status: 401 });
  const db = getDatabase();
  const domain = inboundDomain();
  if (!featureEnabled("inbound_email")) return Response.json({ error: "Forwarding is switched off." }, { status: 503 });
  if (!db || !domain) return Response.json({ error: "Inbound email isn't set up." }, { status: 503 });

  let email;
  try {
    email = parseInbound(await request.json());
  } catch {
    return Response.json({ error: "Not an inbound email payload." }, { status: 400 });
  }
  const token = inboxTokenFrom(email.recipients, domain);
  const [inbox] = token ? await db.select({ tripId: tripInboxes.tripId, startDate: trips.startDate }).from(tripInboxes).innerJoin(trips, eq(trips.id, tripInboxes.tripId)).where(eq(tripInboxes.token, token)).limit(1) : [];
  // Unknown or retired addresses are accepted and dropped, so senders learn nothing about which exist.
  if (!inbox) return Response.json({ ok: true });

  const sender = (await memberEmails(db, inbox.tripId)).get(email.from);
  const [row] = await db
    .insert(inboundMessages)
    .values({ tripId: inbox.tripId, providerMessageId: email.messageId, fromAddress: email.from, subject: email.subject, status: sender ? "received" : "rejected", error: sender ? null : "Only people on the trip can forward bookings to it." })
    .onConflictDoNothing()
    .returning({ id: inboundMessages.id });
  if (!row || !sender) return Response.json({ ok: true });

  after(async () => {
    try {
      const found = await extractBookings({ text: `Subject: ${email.subject}\n\n${email.text}`, tripStart: inbox.startDate ? String(inbox.startDate).slice(0, 10) : undefined, trigger: "email", userId: sender.userId, tripId: inbox.tripId });
      const total = found.journeys.length + found.hotels.length;
      await db.update(inboundMessages).set({ status: total ? "ready" : "empty", found }).where(eq(inboundMessages.id, row.id));
      await announce(db, inbox.tripId, total ? `${sender.name} forwarded ${total} booking${total === 1 ? "" : "s"} to review: ${email.subject}` : `${sender.name} forwarded an email with no bookings in it`);
    } catch (error) {
      const message = error instanceof ExtractUnavailableError ? error.message : "Couldn't read this email. Paste it into Import instead.";
      console.error("Inbound booking extraction failed", error);
      await db.update(inboundMessages).set({ status: "failed", error: message }).where(eq(inboundMessages.id, row.id));
    }
  });
  return Response.json({ ok: true });
}
