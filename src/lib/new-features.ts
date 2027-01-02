/** Features that carry a "New" label until someone opens them in this browser. Drop one once it's no longer news. */
export const NEW_FEATURES = ["claude", "calendar"] as const;
export type NewFeature = (typeof NEW_FEATURES)[number];

const keyFor = (feature: NewFeature) => `tripboard:seen:${feature}`;
// Also kept in memory, so the label goes away for this visit when the browser blocks storage.
const seen = new Set<NewFeature>();
const listeners = new Set<() => void>();

export function isNewFeature(feature: NewFeature) {
  if (seen.has(feature)) return false;
  try {
    return window.localStorage.getItem(keyFor(feature)) === null;
  } catch {
    return true;
  }
}

export function markFeatureSeen(feature: NewFeature) {
  seen.add(feature);
  try {
    window.localStorage.setItem(keyFor(feature), "1");
  } catch {
    // Private mode or full storage: the label comes back on the next visit.
  }
  listeners.forEach((listener) => listener());
}

/** For useSyncExternalStore: follows this tab and, through storage events, other tabs. */
export function subscribeToNewFeatures(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
