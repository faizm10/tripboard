import { randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const MAX_TEXT = 20_000;

/** Postmark's inbound JSON (other providers can be mapped onto it). Only the fields Tripboard reads. */
const inboundSchema = z.object({
  MessageID: z.string().min(1),
  From: z.string().default(""),
  FromFull: z.object({ Email: z.string() }).partial().optional(),
  To: z.string().default(""),
  ToFull: z.array(z.object({ Email: z.string() }).partial()).optional(),
  OriginalRecipient: z.string().optional(),
  Subject: z.string().default(""),
  TextBody: z.string().default(""),
  HtmlBody: z.string().default(""),
  Attachments: z.array(z.object({ Name: z.string().default(""), ContentType: z.string().default(""), Content: z.string().default("") }).partial()).default([]),
}).passthrough();

export type InboundEmail = { messageId: string; from: string; recipients: string[]; subject: string; text: string };

/** Turns an HTML email into readable text: drops styles and scripts, keeps line breaks between blocks. */
export function htmlToText(html: string) {
  return html
    .replace(/<(style|script|head)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6]|table)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function emailOf(value: string) {
  return (/<([^>]+)>/.exec(value)?.[1] ?? value).trim().toLowerCase();
}

export function parseInbound(body: unknown): InboundEmail {
  const email = inboundSchema.parse(body);
  const recipients = [email.OriginalRecipient ?? "", ...(email.ToFull ?? []).map((to) => to.Email ?? ""), ...email.To.split(",")].map(emailOf).filter(Boolean);
  // Calendar invites carry exact times and places; read them alongside the body.
  const calendars = email.Attachments
    .filter((attachment) => /calendar/i.test(attachment.ContentType ?? "") || /\.ics$/i.test(attachment.Name ?? ""))
    .map((attachment) => Buffer.from(attachment.Content ?? "", "base64").toString("utf8"));
  const text = [email.TextBody.trim() || htmlToText(email.HtmlBody), ...calendars].filter(Boolean).join("\n\n").slice(0, MAX_TEXT);
  return { messageId: email.MessageID, from: emailOf(email.FromFull?.Email ?? email.From), recipients: [...new Set(recipients)], subject: email.Subject.slice(0, 300), text };
}

/** The trip token in a forwarding address such as trip-k3j…@in.tripboard.app, if one of the recipients is ours. */
export function inboxTokenFrom(recipients: string[], domain: string) {
  const suffix = `@${domain.toLowerCase()}`;
  for (const recipient of recipients) {
    if (!recipient.endsWith(suffix)) continue;
    const match = /^trip-([a-z0-9]{16,40})(?:\+[^@]*)?@/.exec(recipient);
    if (match) return match[1];
  }
  return null;
}

export const inboxAddress = (token: string, domain: string) => `trip-${token}@${domain}`;

/** 20 characters of lowercase base32: hard to guess, easy to read. */
export function newInboxToken() {
  const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
  return Array.from(randomBytes(20), (byte) => alphabet[byte % 32]).join("");
}

function same(given: string, expected: string) {
  const left = Buffer.from(given);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** The webhook URL carries the secret as Basic auth (Postmark's way) or ?secret=. Fails closed without one. */
export function inboundAuthorized(request: Request, secret: string | undefined) {
  if (!secret || secret.length < 16) return false;
  const header = request.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
    return same(decoded.slice(decoded.indexOf(":") + 1), secret);
  }
  return same(new URL(request.url).searchParams.get("secret") ?? "", secret);
}
