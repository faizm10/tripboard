import { envValue } from "@/lib/env";

/** Parts of the agentic platform that can be switched off without a deploy, by listing them in TRIPBOARD_DISABLE. */
export const FEATURES = ["tripguard_flights", "tripguard_conditions", "tripguard_recovery", "tripguard_notifications", "tripguard_briefs", "inbound_email"] as const;
export type Feature = (typeof FEATURES)[number];

export const FEATURE_LABELS: Record<Feature, string> = {
  tripguard_flights: "Flight checks",
  tripguard_conditions: "Weather and travel advice checks",
  tripguard_recovery: "Recovery plans",
  tripguard_notifications: "Alert delivery (email, push, iMessage)",
  tripguard_briefs: "Morning briefs",
  inbound_email: "Forwarded booking emails",
};

/** The switched-off features in a comma list such as "tripguard_briefs, inbound_email"; "all" turns everything off. */
export function disabledFeatures(value: string | undefined): Set<Feature> {
  const names = (value ?? "").split(",").map((name) => name.trim().toLowerCase()).filter(Boolean);
  if (names.includes("all")) return new Set(FEATURES);
  return new Set(FEATURES.filter((feature) => names.includes(feature)));
}

/** Everything is on unless TRIPBOARD_DISABLE names it: these are kill switches, not rollouts. */
export function featureEnabled(feature: Feature) {
  return !disabledFeatures(envValue("TRIPBOARD_DISABLE")).has(feature);
}
