const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Weather and advisories change slowly: twice a day for weather in the last week, daily for advisories. */
export function nextSlowCheck(kind: "weather" | "advisory", now: Date) {
  return new Date(now.getTime() + (kind === "weather" ? 12 : 24) * HOUR);
}

/** A failed check backs off so a broken provider isn't hammered: 5, 10, 20… minutes, at most 2 hours. */
export function retryAfterFailure(failures: number, now: Date) {
  return new Date(now.getTime() + Math.min(120, 5 * 2 ** Math.max(0, failures - 1)) * MINUTE);
}
