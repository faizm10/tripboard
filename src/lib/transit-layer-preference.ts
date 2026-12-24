/** Whether the trip map shows subway, tram and rail lines. Off by default, remembered in this browser. */

const KEY = "tripboard:map-transit-layer";
const listeners = new Set<() => void>();

function storage() {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readTransitLayer() {
  try {
    return storage()?.getItem(KEY) === "on";
  } catch {
    return false;
  }
}

export function writeTransitLayer(on: boolean) {
  try {
    if (on) storage()?.setItem(KEY, "on");
    else storage()?.removeItem(KEY);
  } catch {
    // Private mode or full storage: the toggle still works for this page.
  }
  listeners.forEach((listener) => listener());
}

/** For useSyncExternalStore: follows this tab's toggles and other tabs' storage events. */
export function subscribeTransitLayer(listener: () => void) {
  const onStorage = (event: StorageEvent) => { if (event.key === KEY) listener(); };
  listeners.add(listener);
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}
