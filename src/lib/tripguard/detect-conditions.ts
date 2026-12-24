import type { Detected, Severity } from "./incidents";
import type { Advisory } from "./providers/advisories";
import type { ForecastDay, OfficialAlert } from "./providers/weather";

const dayName = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });

type Rule = { id: string; severity: Severity; title: string; detail: string };

/** Forecast thresholds that change plans: storms, strong gusts, heavy rain or snow, and extreme heat or cold. */
export function weatherRules(day: ForecastDay): Rule[] {
  const rules: Rule[] = [];
  if (day.code != null && [95, 96, 99].includes(day.code)) rules.push({ id: "storm", severity: "warning", title: day.code === 95 ? "Thunderstorms" : "Thunderstorms with hail", detail: "Outdoor plans and flights may be disrupted." });
  if (day.gusts != null && day.gusts >= 70) rules.push({ id: "wind", severity: day.gusts >= 100 ? "critical" : "warning", title: `Gusts to ${Math.round(day.gusts)} km/h`, detail: "Ferries, cable cars and some flights may not run." });
  if (day.rain != null && day.rain >= 50) rules.push({ id: "rain", severity: day.rain >= 100 ? "critical" : "warning", title: `${Math.round(day.rain)} mm of rain`, detail: "Expect flooding risk and slow transport." });
  if (day.snow != null && day.snow >= 10) rules.push({ id: "snow", severity: day.snow >= 25 ? "critical" : "warning", title: `${Math.round(day.snow)} cm of snow`, detail: "Roads, trains and flights may be delayed." });
  if (day.high != null && day.high >= 38) rules.push({ id: "heat", severity: day.high >= 43 ? "critical" : "warning", title: `Extreme heat, up to ${Math.round(day.high)}°C`, detail: "Plan indoor time in the afternoon and carry water." });
  if (day.low != null && day.low <= -20) rules.push({ id: "cold", severity: day.low <= -30 ? "critical" : "warning", title: `Extreme cold, down to ${Math.round(day.low)}°C`, detail: "Dress for frostbite risk and check transport." });
  return rules;
}

/** Weather problems for one city on the days the group is there. */
export function detectWeather({ cityId, cityName, days, alerts = [] }: { cityId: string; cityName: string; days: ForecastDay[]; alerts?: OfficialAlert[] }): Detected[] {
  const subjectKey = `city:${cityId}`;
  const found: Detected[] = days.flatMap((day) => weatherRules(day).map((rule): Detected => ({
    kind: "weather",
    severity: rule.severity,
    fingerprint: `${subjectKey}:${day.date}:${rule.id}:${rule.severity}`,
    title: `${rule.title} in ${cityName} on ${dayName(day.date)}`,
    detail: `${rule.detail} Forecast from Open-Meteo; it can change.`,
    subjectKey,
    impact: { date: day.date, rule: rule.id },
  })));
  for (const alert of alerts) {
    if (alert.severity !== "Extreme" && alert.severity !== "Severe") continue;
    found.push({
      kind: "weather",
      severity: alert.severity === "Extreme" ? "critical" : "warning",
      fingerprint: `${subjectKey}:alert:${alert.id}`,
      title: `${alert.event} for ${cityName}`,
      detail: `${alert.headline} (${alert.source}).`,
      subjectKey,
      impact: { alertId: alert.id, ends: alert.ends },
    });
  }
  return found;
}

/** Government advice at "avoid non-essential travel" (level 3) or higher is worth telling the group about. */
export function detectAdvisory({ countryKey, country, advisories }: { countryKey: string; country: string; advisories: Advisory[] }): Detected[] {
  const subjectKey = `country:${countryKey}`;
  return advisories.filter((advisory) => advisory.level >= 3).map((advisory): Detected => ({
    kind: "advisory",
    severity: advisory.level === 4 ? "critical" : "warning",
    fingerprint: `${subjectKey}:${advisory.source}:${advisory.level}`,
    title: `${advisory.source} advises: ${advisory.advice || `level ${advisory.level}`} for ${country}`,
    detail: `Check ${advisory.url} for which regions it covers, and your travel insurance, before you go.`,
    subjectKey,
    impact: { source: advisory.source, level: advisory.level, url: advisory.url },
  }));
}
