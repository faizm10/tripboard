"use client";

import { useSyncExternalStore } from "react";
import { isNewFeature, subscribeToNewFeatures, type NewFeature } from "@/lib/new-features";

/** A small "New" label that goes away once the feature has been opened. */
export function NewBadge({ feature }: { feature: NewFeature }) {
  // The server can't know what this browser has seen, so the label only appears once the page is running.
  const isNew = useSyncExternalStore(subscribeToNewFeatures, () => isNewFeature(feature), () => false);
  return isNew ? <span className="new-badge">New</span> : null;
}
