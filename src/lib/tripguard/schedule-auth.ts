import { timingSafeEqual } from "node:crypto";
import { envValue } from "@/lib/env";

/** Only Vercel's scheduler (or someone holding CRON_SECRET) may run a TripGuard pass. Fails closed. */
export function scheduleAuthorized(request: Request, secret = envValue("CRON_SECRET")) {
  if (!secret || secret.length < 16) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
