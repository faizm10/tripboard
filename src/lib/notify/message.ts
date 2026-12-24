import type { Detected, Severity } from "@/lib/tripguard/incidents";

/** What any channel sends: a short title, a plain-text body and where tapping it should go. */
export type OutgoingMessage = { title: string; body: string; url: string; severity: Severity; tag: string };

/**
 * Something that can reach one person: email, Web Push, or a messaging app such as iMessage via Photon.
 * Implementations decide how to format; they return a reason when the person can't be reached this way.
 */
export interface MessagingChannel {
  name: "email" | "push" | "message";
  available(): boolean;
  send(recipient: Recipient, message: OutgoingMessage): Promise<{ sent: boolean; reason?: string }>;
}

export type Recipient = { userId: string; name: string; email: string | null };

const RANK: Record<Severity, number> = { info: 0, warning: 1, critical: 2 };

export function meetsSeverity(severity: Severity, minimum: Severity) {
  return RANK[severity] >= RANK[minimum];
}

/** One TripGuard incident written for a person on the trip. */
export function incidentMessage(incident: Pick<Detected, "title" | "detail" | "severity" | "fingerprint">, trip: { id: string; title: string }, origin: string): OutgoingMessage {
  return {
    title: incident.severity === "critical" ? `Action needed: ${incident.title}` : incident.title,
    body: [incident.detail, `Trip: ${trip.title}`].filter(Boolean).join("\n"),
    url: `${origin.replace(/\/$/, "")}/trips/${trip.id}?tripguard=1`,
    severity: incident.severity,
    tag: incident.fingerprint,
  };
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

/** A small, plain email: no images or tracking, readable in any client. */
export function emailHtml(message: OutgoingMessage) {
  const lines = message.body.split("\n").map((line) => `<p style="margin:0 0 8px">${escapeHtml(line)}</p>`).join("");
  return `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,sans-serif;color:#111;line-height:1.5;max-width:520px;margin:0 auto;padding:24px">
<p style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#666;margin:0 0 8px">TripGuard</p>
<h1 style="font-size:20px;margin:0 0 12px">${escapeHtml(message.title)}</h1>${lines}
<p style="margin:20px 0"><a href="${escapeHtml(message.url)}" style="background:#111;color:#fff;padding:10px 16px;border-radius:999px;text-decoration:none">Open the trip</a></p>
<p style="font-size:12px;color:#666">You get these because you're on this trip. Change TripGuard alerts in your Tripboard account.</p></body></html>`;
}
