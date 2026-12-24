import { envValue } from "@/lib/env";
import { emailHtml, type MessagingChannel } from "./message";

/** Email through Resend's REST API. Off unless RESEND_API_KEY and TRIPGUARD_EMAIL_FROM are set. */
export function emailChannel(): MessagingChannel {
  const key = envValue("RESEND_API_KEY");
  const from = envValue("TRIPGUARD_EMAIL_FROM");
  return {
    name: "email",
    available: () => Boolean(key && from),
    async send(recipient, message) {
      if (!key || !from) return { sent: false, reason: "Email isn't set up." };
      if (!recipient.email) return { sent: false, reason: "No email address." };
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `${message.tag}:${recipient.userId}`.slice(0, 256) },
        body: JSON.stringify({ from, to: [recipient.email], subject: message.title, text: `${message.body}\n\n${message.url}`, html: emailHtml(message) }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) return { sent: false, reason: `Resend answered ${response.status}` };
      return { sent: true };
    },
  };
}
