import { sql } from "drizzle-orm";
import type { getDatabase } from "@/lib/db";
import { connectedAppLimits } from "@/lib/db/schema";

type Database = NonNullable<ReturnType<typeof getDatabase>>;

/** Counted in the database because server instances don't share memory. */
export const LIMITS = {
  calls: { max: 60, seconds: 60 },
  searches: { max: 200, seconds: 86_400 },
  drafts: { max: 60, seconds: 86_400 },
} as const;

/** Counts one use and says whether the person is still inside the limit. */
export async function withinLimit(db: Database, userId: string, limit: keyof typeof LIMITS) {
  const { max, seconds } = LIMITS[limit];
  const expired = sql`${connectedAppLimits.windowStart} < now() - make_interval(secs => ${seconds})`;
  const [row] = await db
    .insert(connectedAppLimits)
    .values({ key: `${userId}:${limit}`, calls: 1 })
    .onConflictDoUpdate({
      target: connectedAppLimits.key,
      set: {
        calls: sql`case when ${expired} then 1 else ${connectedAppLimits.calls} + 1 end`,
        windowStart: sql`case when ${expired} then now() else ${connectedAppLimits.windowStart} end`,
      },
    })
    .returning({ calls: connectedAppLimits.calls });
  return row.calls <= max;
}
