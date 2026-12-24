import type { ForecastDay } from "@/lib/tripguard/providers/weather";

export type BriefJourney = { label: string; from: string; to: string; departs: string; arrives: string; arrivalDate: string; date: string };
export type BriefInput = {
  tripTitle: string;
  date: string;
  dayNumber: number;
  totalDays: number;
  journeys: BriefJourney[];
  plans: { time: string | null; title: string }[];
  notes: string[];
  stayTonight: string | null;
  weather: ForecastDay | null;
  alerts: string[];
};

const WEATHER_WORDS: [number[], string][] = [
  [[0], "clear"], [[1, 2], "mostly sunny"], [[3], "cloudy"], [[45, 48], "foggy"],
  [[51, 53, 55, 56, 57], "drizzle"], [[61, 63, 65, 66, 67, 80, 81, 82], "rain"], [[71, 73, 75, 77, 85, 86], "snow"], [[95, 96, 99], "thunderstorms"],
];

export function weatherLine(day: ForecastDay | null) {
  if (!day || day.high == null || day.low == null) return null;
  const words = WEATHER_WORDS.find(([codes]) => day.code != null && codes.includes(day.code))?.[1];
  const rain = day.rain != null && day.rain >= 1 ? `, ${Math.round(day.rain)} mm of rain` : "";
  return `${words ? `${words[0].toUpperCase()}${words.slice(1)}, ` : ""}${Math.round(day.low)}–${Math.round(day.high)}°C${rain}`;
}

/** The morning brief: what's moving today, what's planned, where you sleep, the weather and anything TripGuard is worried about. */
export function composeBrief(input: BriefInput) {
  const heading = new Date(`${input.date}T12:00:00Z`).toLocaleDateString("en", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  const lines: string[] = [];
  if (input.alerts.length) lines.push(`Needs attention: ${input.alerts.join("; ")}`);
  for (const journey of input.journeys) lines.push(`${journey.label}: ${journey.from} ${journey.departs} → ${journey.to} ${journey.arrives}${journey.arrivalDate !== journey.date ? " (next day)" : ""}`);
  const weather = weatherLine(input.weather);
  if (weather) lines.push(`Weather: ${weather}`);
  if (input.plans.length) lines.push(`Today: ${input.plans.map((plan) => (plan.time ? `${plan.time} ${plan.title}` : plan.title)).join(" · ")}`);
  for (const note of input.notes.slice(0, 3)) lines.push(`Note: ${note}`);
  if (input.stayTonight) lines.push(`Tonight: ${input.stayTonight}`);
  if (lines.length === (input.alerts.length ? 1 : 0)) lines.push("Nothing planned yet. A free day.");
  return {
    title: `Day ${input.dayNumber} of ${input.totalDays}: ${heading}`,
    body: [`${input.tripTitle}`, ...lines].join("\n"),
  };
}
