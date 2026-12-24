const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * When to look at a journey next: daily while it's far off, then more often as departure nears,
 * every 15 minutes from three hours out until it lands, and never again two hours after arrival.
 * About 25 checks per flight, which keeps paid status lookups cheap.
 */
export function nextFlightCheck(departure: Date, arrival: Date, now: Date): Date | null {
  const untilDeparture = departure.getTime() - now.getTime();
  if (now.getTime() > arrival.getTime() + 2 * HOUR) return null;
  if (untilDeparture <= 3 * HOUR) return new Date(now.getTime() + 15 * MINUTE);
  if (untilDeparture <= 6 * HOUR) return new Date(Math.min(now.getTime() + HOUR, departure.getTime() - 3 * HOUR));
  if (untilDeparture <= 24 * HOUR) return new Date(Math.min(now.getTime() + 3 * HOUR, departure.getTime() - 6 * HOUR));
  if (untilDeparture <= 72 * HOUR) return new Date(Math.min(now.getTime() + 12 * HOUR, departure.getTime() - 24 * HOUR));
  return new Date(Math.min(now.getTime() + 24 * HOUR, departure.getTime() - 72 * HOUR));
}

/** Weather and advisories change slowly: twice a day for weather in the last week, daily for advisories. */
export function nextSlowCheck(kind: "weather" | "advisory", now: Date) {
  return new Date(now.getTime() + (kind === "weather" ? 12 : 24) * HOUR);
}

/** A failed check backs off so a broken provider isn't hammered: 5, 10, 20… minutes, at most 2 hours. */
export function retryAfterFailure(failures: number, now: Date) {
  return new Date(now.getTime() + Math.min(120, 5 * 2 ** Math.max(0, failures - 1)) * MINUTE);
}
