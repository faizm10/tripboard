import { z } from "zod";

/** Suggestions shown as chips. People can still type their own. */
export const DIET_OPTIONS = ["Vegetarian", "Vegan", "Pescatarian", "Halal", "Kosher", "Gluten-free", "Dairy-free", "Nut allergy", "No pork", "No alcohol"] as const;
export const INTEREST_OPTIONS = ["Food", "Coffee", "Nightlife", "Museums", "History", "Architecture", "Art", "Music", "Nature", "Hiking", "Beaches", "Markets", "Shopping", "Sports", "Photography"] as const;
export const PACES = ["relaxed", "balanced", "packed"] as const;
export type Pace = (typeof PACES)[number];

export const PACE_LABELS: Record<Pace, string> = {
  relaxed: "Relaxed: one or two things a day",
  balanced: "Balanced: a full day with breaks",
  packed: "Packed: see as much as possible",
};

const tag = z.string().trim().min(1).max(40);
const isoDate = z.iso.date();

/** What one traveller wants from a trip. Every field is optional so a half-filled profile still helps. */
export const preferencesSchema = z.object({
  diet: z.array(tag).max(12).default([]),
  interests: z.array(tag).max(20).default([]),
  pace: z.enum(PACES).nullable().default(null),
  /** Their own total budget for the trip, in cents of `currency`. */
  budget: z.object({ amountCents: z.int().positive().max(1_000_000_000), currency: z.string().regex(/^[A-Z]{3}$/) }).nullable().default(null),
  /** The dates they can travel, when that limits the trip. */
  availability: z.object({ from: isoDate, to: isoDate }).refine((range) => range.from <= range.to, "The end date comes before the start date.").nullable().default(null),
  mobility: z.string().trim().max(200).default(""),
  notes: z.string().trim().max(500).default(""),
});
export type Preferences = z.infer<typeof preferencesSchema>;

export const EMPTY_PREFERENCES: Preferences = preferencesSchema.parse({});

/** Reads stored JSON leniently: anything unreadable counts as no preferences rather than an error. */
export function readPreferences(value: unknown): Preferences {
  const parsed = preferencesSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : EMPTY_PREFERENCES;
}

/** Tags are deduplicated case-insensitively, keeping the first spelling. */
export function uniqueTags(tags: string[]) {
  const seen = new Set<string>();
  return tags.map((value) => value.trim()).filter((value) => {
    const key = value.toLowerCase();
    if (!value || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function isEmptyPreferences(preferences: Preferences) {
  return !preferences.diet.length && !preferences.interests.length && !preferences.pace && !preferences.budget && !preferences.availability && !preferences.mobility && !preferences.notes;
}

export function formatBudget(budget: NonNullable<Preferences["budget"]>) {
  return new Intl.NumberFormat("en", { style: "currency", currency: budget.currency, maximumFractionDigits: 0 }).format(budget.amountCents / 100);
}

/** One plain line per traveller for the assistant's picture of the group. */
export function describePreferences(name: string, preferences: Preferences) {
  if (isEmptyPreferences(preferences)) return `${name}: no preferences shared yet`;
  const parts = [
    preferences.diet.length ? `diet ${preferences.diet.join(", ")}` : "",
    preferences.interests.length ? `likes ${preferences.interests.join(", ")}` : "",
    preferences.pace ? `${preferences.pace} pace` : "",
    preferences.budget ? `budget ${formatBudget(preferences.budget)} total` : "",
    preferences.availability ? `free ${preferences.availability.from} to ${preferences.availability.to}` : "",
    preferences.mobility ? `mobility: ${preferences.mobility}` : "",
    preferences.notes ? `notes: ${preferences.notes}` : "",
  ].filter(Boolean);
  return `${name}: ${parts.join("; ")}`;
}

/** Where a traveller's preferences came from: set for this trip, their saved defaults, or nothing yet. */
export type PreferenceSource = "trip" | "default" | "none";

export type TravelerPreferences = {
  userId: string;
  name: string;
  preferences: Preferences;
  source: PreferenceSource;
};

/** Picks each member's trip preferences, falling back to their saved defaults. */
export function mergeTravelerPreferences(
  members: { userId: string; name: string }[],
  tripRows: { userId: string; preferences: unknown }[],
  profileRows: { userId: string; preferences: unknown }[],
): TravelerPreferences[] {
  const trip = new Map(tripRows.map((row) => [row.userId, row.preferences]));
  const profile = new Map(profileRows.map((row) => [row.userId, row.preferences]));
  return members.map((member) => {
    if (trip.has(member.userId)) return { ...member, preferences: readPreferences(trip.get(member.userId)), source: "trip" as const };
    if (profile.has(member.userId)) return { ...member, preferences: readPreferences(profile.get(member.userId)), source: "default" as const };
    return { ...member, preferences: EMPTY_PREFERENCES, source: "none" as const };
  });
}
