import { eq } from "drizzle-orm";
import { hoursFromFoursquare, hoursFromGoogle, type DayHours, type RegularHours } from "@/lib/day-context";
import { getDatabase } from "@/lib/db";
import { placeHours } from "@/lib/db/schema";

/** A place's weekly hours, in the shape of whichever provider had them. */
export type WeeklyHours =
  | { provider: "google"; weekdayDescriptions: string[] }
  | { provider: "foursquare"; regularHours: RegularHours[] };

const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export function hoursOn(weekly: WeeklyHours, date: string): DayHours {
  return weekly.provider === "google"
    ? hoursFromGoogle(weekly.weekdayDescriptions, date)
    : hoursFromFoursquare(weekly.regularHours, date);
}

/** Saved hours less than 30 days old, or null. A database problem counts as nothing saved. */
export async function readPlaceHours(placeId: string): Promise<WeeklyHours | null> {
  try {
    const database = getDatabase();
    if (!database) return null;
    const [row] = await database.select().from(placeHours).where(eq(placeHours.placeId, placeId)).limit(1);
    if (!row || Date.now() - row.fetchedAt.getTime() >= MAX_AGE_MS) return null;
    if (row.provider === "google") {
      return row.weekdayDescriptions?.length ? { provider: "google", weekdayDescriptions: row.weekdayDescriptions } : null;
    }
    return row.regularHours?.length ? { provider: "foursquare", regularHours: row.regularHours } : null;
  } catch (error) {
    console.error("Could not read saved opening hours", error);
    return null;
  }
}

/** Saves a place's hours for everyone. Failing to save never fails the request. */
export async function savePlaceHours(placeId: string, weekly: WeeklyHours): Promise<void> {
  try {
    const values = {
      provider: weekly.provider,
      weekdayDescriptions: weekly.provider === "google" ? weekly.weekdayDescriptions : null,
      regularHours: weekly.provider === "foursquare" ? weekly.regularHours : null,
      fetchedAt: new Date(),
    };
    await getDatabase()
      ?.insert(placeHours)
      .values({ placeId, ...values })
      .onConflictDoUpdate({ target: placeHours.placeId, set: values });
  } catch (error) {
    console.error("Could not save opening hours", error);
  }
}
