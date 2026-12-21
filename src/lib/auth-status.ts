import { sql } from "drizzle-orm";
import { getDatabase } from "@/lib/db";
import { authSettings } from "@/lib/env";

const OUTAGE_CACHE_MS = 60_000;
const PROBE_TIMEOUT_MS = 3_000;
let outageCache: { checkedAt: number; unavailable: boolean } | null = null;

/** Clears the cached answer. Tests use it; nothing else needs to. */
export function resetSignInProbe() {
  outageCache = null;
}

/**
 * True when sign-in is set up but can't work because the database that holds the
 * accounts is refusing queries (paused, over quota, or down). Cached for a minute
 * so the sign-in pages don't probe on every render. A probe that only times out
 * counts as available, so a slow network never hides the form.
 */
export async function isSignInUnavailable() {
  const db = getDatabase();
  if (!authSettings() || !db) return false;
  if (outageCache && Date.now() - outageCache.checkedAt < OUTAGE_CACHE_MS) return outageCache.unavailable;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let unavailable = false;
  try {
    await Promise.race([
      db.execute(sql`select 1`),
      new Promise((resolve) => { timer = setTimeout(resolve, PROBE_TIMEOUT_MS); }),
    ]);
  } catch {
    unavailable = true;
  } finally {
    clearTimeout(timer);
  }
  outageCache = { checkedAt: Date.now(), unavailable };
  return unavailable;
}
