import type { Trip } from "@/lib/types";

const HIDDEN = "[hidden]";
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const INVITE = /(?:https?:\/\/[^\s/]+)?\/invite\/[^\s)"'<>]+/gi;
/** Booking links often carry a reference or a login token after the "?". */
const LINK_EXTRAS = /(https?:\/\/[^\s?#)"'<>]+)[?#][^\s)"'<>]*/gi;
const API_KEY = /\b(?:sk|pk|rk|xai|ghp|pho_sk|whsec|AIza)[-_A-Za-z0-9]{16,}/g;
const LABELLED_CODE = /\b((?:confirmation|booking|reservation|ticket|e-ticket|record locator|locator|pnr|reference|ref)\b(?:\s+(?:code|number|no\.?|reference|ref|id))*)(\s*(?:is\b|[:#=-])*\s*)([A-Z0-9][A-Z0-9-]{4,})\b/gi;

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Takes private details out of trip text before it leaves for a connected app. Trip data has fields
 * for some of these, but people also paste emails, links and codes into notes and the agenda.
 */
export function redactText(text: string, codes: string[] = []) {
  let result = text;
  for (const code of codes) {
    if (code.length < 4) continue;
    // Matches the saved code however it was typed, such as "AB C-123" for ABC123.
    const loose = [...code.replace(/[\s-]/g, "")].map(escapeRegExp).join("[\\s-]?");
    result = result.replace(new RegExp(`(?<![A-Za-z0-9])${loose}(?![A-Za-z0-9])`, "gi"), HIDDEN);
  }
  return result
    .replace(INVITE, HIDDEN)
    .replace(LINK_EXTRAS, "$1")
    .replace(EMAIL, HIDDEN)
    .replace(API_KEY, HIDDEN)
    .replace(LABELLED_CODE, (match, label: string, gap: string, code: string) => {
      const looksLikeCode = /\d/.test(code) || (code === code.toUpperCase() && (/[:#=]/.test(gap) || /code|number|locator|pnr/i.test(label)));
      return looksLikeCode ? `${label}${gap}${HIDDEN}` : match;
    });
}

export function redactForApp(trip: Pick<Trip, "bookingDetails">, text: string) {
  return redactText(text, Object.values(trip.bookingDetails ?? {}).map((details) => details.confirmationCode));
}
