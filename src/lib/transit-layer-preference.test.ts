import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readTransitLayer, subscribeTransitLayer, writeTransitLayer } from "./transit-layer-preference";

// Node's own localStorage global shadows jsdom's in this environment, so give the window a simple one.
let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value), removeItem: (key: string) => store.delete(key) },
  });
});
afterEach(() => vi.restoreAllMocks());

describe("transit layer preference", () => {
  it("is off until turned on, and remembers the choice", () => {
    expect(readTransitLayer()).toBe(false);
    writeTransitLayer(true);
    expect(readTransitLayer()).toBe(true);
    expect(store.get("tripboard:map-transit-layer")).toBe("on");
    writeTransitLayer(false);
    expect(readTransitLayer()).toBe(false);
    expect(store.has("tripboard:map-transit-layer")).toBe(false);
  });

  it("tells subscribers about toggles here and in other tabs, until they unsubscribe", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeTransitLayer(listener);
    writeTransitLayer(true);
    window.dispatchEvent(new StorageEvent("storage", { key: "tripboard:map-transit-layer" }));
    window.dispatchEvent(new StorageEvent("storage", { key: "something-else" }));
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    writeTransitLayer(false);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("still toggles, reading as off, when storage throws", () => {
    Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); }, removeItem: () => {} } });
    const listener = vi.fn();
    const unsubscribe = subscribeTransitLayer(listener);
    expect(() => writeTransitLayer(true)).not.toThrow();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(readTransitLayer()).toBe(false);
    unsubscribe();
  });
});
