import { envValue } from "@/lib/env";
import { accessToken, gcpSettings, monitoring, type SeriesResponse } from "@/lib/gcp-monitoring";

/**
 * What Tripboard's Google calls cost, this month against the same days last month. Feeds /admin/platform.
 *
 * Google has no API for spend. With a Cloud Billing export to BigQuery (GCP_BILLING_TABLE) these are the
 * billed amounts. Without one they are estimated from Cloud Monitoring call counts and list prices.
 * Months and days are Pacific, which is how Google bills and resets the free allowance.
 */

const PACIFIC = "America/Los_Angeles";
const CACHE_MS = 10 * 60_000;
const BIGQUERY_SCOPE = "https://www.googleapis.com/auth/bigquery.readonly";

const GET_PLACE = "google.maps.places.v1.Places.GetPlace";
const PHOTO_MEDIA = "google.maps.places.v1.Places.GetPhotoMedia";

type Counts = Record<string, number>;

/**
 * List prices in USD per 1,000 calls up to 100,000 a month, after the monthly free allowance. Checked
 * 2026-12-31 against developers.google.com/maps/billing-and-pricing/pricing.
 */
const PRICES: { name: string; free: number; per1000: number; calls: (counts: Counts) => number }[] = [
  // Google counts opening hours and photo lookups as the same method. Each photo shown needs one free
  // photo lookup, so what's left over is roughly the opening hours calls.
  { name: "Opening hours (Place Details Enterprise)", free: 1_000, per1000: 20, calls: (counts) => Math.max(0, (counts[GET_PLACE] ?? 0) - (counts[PHOTO_MEDIA] ?? 0)) },
  { name: "Place photos", free: 1_000, per1000: 7, calls: (counts) => counts[PHOTO_MEDIA] ?? 0 },
  { name: "Place search (Text Search Pro)", free: 5_000, per1000: 32, calls: (counts) => counts["google.maps.places.v1.Places.SearchText"] ?? 0 },
  { name: "Autocomplete", free: 10_000, per1000: 2.83, calls: (counts) => counts["google.maps.places.v1.Places.AutocompletePlaces"] ?? 0 },
  { name: "Geocoding", free: 10_000, per1000: 5, calls: (counts) => counts["google.places.Geocoding.Http"] ?? 0 },
  { name: "Transit routes", free: 10_000, per1000: 5, calls: (counts) => counts["google.maps.routing.v2.Routes.ComputeRoutes"] ?? 0 },
  { name: "Time zones", free: 10_000, per1000: 5, calls: (counts) => counts["google.maps.Timezone.Http"] ?? 0 },
];
const SERVICES = ["places.googleapis.com", "geocoding-backend.googleapis.com", "routes.googleapis.com", "timezone-backend.googleapis.com"];

/** One kind of call on one Pacific day. */
export type CostRow = { date: string; name: string; calls: number; cost: number };
type Usage = { calls: number; cost: number };
export type CostLine = { name: string; current: Usage; previous: Usage };
export type CostSummary = {
  /** Today's Pacific date. `previous` covers last month up to the same day. */
  today: string;
  current: Usage;
  previous: Usage;
  previousFullMonth: Usage;
  lines: CostLine[];
  daily: { date: string; cost: number }[];
};
export type GoogleCosts =
  | (CostSummary & { ok: true; source: "billed" | "estimated"; currency: string; billingError: string | null })
  | { ok: false; error: string };

export function pacificDate(time: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: PACIFIC, year: "numeric", month: "2-digit", day: "2-digit" }).format(time);
}

/** Every date from the first of last month through today. */
export function costDates(today: string) {
  const [year, month] = today.split("-").map(Number);
  const dates: string[] = [];
  for (let time = Date.UTC(year, month - 2, 1); ; time += 86_400_000) {
    const date = new Date(time).toISOString().slice(0, 10);
    dates.push(date);
    if (date >= today) return dates;
  }
}

/** Adds hourly call counts up by Pacific day and method. */
export function countsByDay(body: SeriesResponse) {
  const days = new Map<string, Counts>();
  for (const series of body.timeSeries ?? []) {
    const method = series.resource?.labels.method ?? "";
    for (const point of series.points ?? []) {
      const date = pacificDate(new Date(Date.parse(point.interval.endTime) - 1));
      const counts = days.get(date) ?? {};
      counts[method] = (counts[method] ?? 0) + (point.value.doubleValue ?? Number(point.value.int64Value ?? 0));
      days.set(date, counts);
    }
  }
  return days;
}

/** Prices each day's calls. The free allowance is used up from the 1st, so the same call can cost nothing early in a month. */
export function estimateCosts(days: Map<string, Counts>, dates: string[]): CostRow[] {
  const rows: CostRow[] = [];
  for (const { name, free, per1000, calls } of PRICES) {
    let month = "";
    let counts: Counts = {};
    let used = 0;
    for (const date of dates) {
      if (date.slice(0, 7) !== month) {
        month = date.slice(0, 7);
        counts = {};
        used = 0;
      }
      for (const [method, count] of Object.entries(days.get(date) ?? {})) counts[method] = (counts[method] ?? 0) + count;
      const total = Math.max(used, calls(counts));
      if (total > used) {
        rows.push({ date, name, calls: total - used, cost: ((Math.max(0, total - free) - Math.max(0, used - free)) * per1000) / 1000 });
      }
      used = total;
    }
  }
  return rows;
}

export function summarizeCosts(rows: CostRow[], today: string): CostSummary {
  const dates = costDates(today);
  const month = today.slice(0, 7);
  const add = (usage: Usage, row: CostRow) => { usage.calls += row.calls; usage.cost += row.cost; };
  const current = { calls: 0, cost: 0 };
  const previous = { calls: 0, cost: 0 };
  const previousFullMonth = { calls: 0, cost: 0 };
  const lines = new Map<string, CostLine>();
  const daily = new Map(dates.map((date) => [date, 0]));
  for (const row of rows) {
    if (!daily.has(row.date)) continue;
    daily.set(row.date, daily.get(row.date)! + row.cost);
    const line = lines.get(row.name) ?? { name: row.name, current: { calls: 0, cost: 0 }, previous: { calls: 0, cost: 0 } };
    lines.set(row.name, line);
    if (row.date.startsWith(month)) {
      add(current, row);
      add(line.current, row);
      continue;
    }
    add(previousFullMonth, row);
    if (row.date.slice(8) <= today.slice(8)) {
      add(previous, row);
      add(line.previous, row);
    }
  }
  return {
    today,
    current,
    previous,
    previousFullMonth,
    lines: [...lines.values()]
      .filter((line) => line.current.calls || line.previous.calls)
      .sort((a, b) => Math.max(b.current.cost, b.previous.cost) - Math.max(a.current.cost, a.previous.cost) || b.current.calls - a.current.calls),
    daily: [...daily].map(([date, cost]) => ({ date, cost })),
  };
}

/** `project.dataset.table`, the way BigQuery shows it. Anything else is refused because it goes into the SQL. */
export function billingTable(value = envValue("GCP_BILLING_TABLE")) {
  if (!value) return null;
  if (!/^[a-z0-9-]+\.\w+\.\w+$/.test(value)) throw new Error("GCP_BILLING_TABLE should look like project.dataset.table.");
  return value;
}

/** Usage after credits and before tax, per Pacific day and SKU. */
export function billingQuery(table: string) {
  return `SELECT FORMAT_DATE('%F', DATE(usage_start_time, '${PACIFIC}')) AS day, sku.description AS name,
  SUM(usage.amount) AS calls,
  SUM(cost) + SUM(IFNULL((SELECT SUM(credit.amount) FROM UNNEST(credits) AS credit), 0)) AS cost,
  ANY_VALUE(currency) AS currency
FROM \`${table}\`
WHERE project.id = @project AND cost_type != 'tax' AND usage_start_time >= TIMESTAMP(@start, '${PACIFIC}')
GROUP BY day, name`;
}

type QueryResponse = { jobComplete?: boolean; rows?: { f: { v: string | null }[] }[]; error?: { message?: string } };

export function billedRows(body: QueryResponse) {
  const rows = (body.rows ?? []).map(({ f }) => ({ date: f[0].v ?? "", name: f[1].v ?? "Other", calls: Number(f[2].v ?? 0), cost: Number(f[3].v ?? 0) }));
  return { rows, currency: body.rows?.[0]?.f[4].v ?? "USD" };
}

type Settings = NonNullable<ReturnType<typeof gcpSettings>>;

async function readBilling(table: string, { projectId, account }: Settings, start: string) {
  const response = await fetch(`https://bigquery.googleapis.com/bigquery/v2/projects/${projectId}/queries`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken(account, BIGQUERY_SCOPE)}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      query: billingQuery(table),
      useLegacySql: false,
      parameterMode: "NAMED",
      queryParameters: [
        { name: "project", parameterType: { type: "STRING" }, parameterValue: { value: projectId } },
        { name: "start", parameterType: { type: "STRING" }, parameterValue: { value: start } },
      ],
      maximumBytesBilled: String(1024 ** 3),
      timeoutMs: 10_000,
    }),
    cache: "no-store",
  });
  const body = await response.json().catch(() => ({})) as QueryResponse;
  if (!response.ok) throw new Error(body.error?.message ?? `BigQuery answered ${response.status}.`);
  if (!body.jobComplete) throw new Error("BigQuery took too long.");
  if (!body.rows?.length) throw new Error("The billing export has no Tripboard costs yet. A new export can take a few days to fill.");
  return billedRows(body);
}

async function readEstimate({ projectId, account }: Settings, dates: string[], now: Date) {
  const params = new URLSearchParams({
    filter: `metric.type="serviceruntime.googleapis.com/api/request_count" AND resource.type="consumed_api" AND metric.label.response_code_class="2xx" AND (${SERVICES.map((service) => `resource.label.service="${service}"`).join(" OR ")})`,
    // A day early, so the first Pacific day is whole; summarizeCosts drops the rest.
    "interval.startTime": new Date(Date.parse(`${dates[0]}T00:00:00Z`)).toISOString(),
    "interval.endTime": new Date(Math.ceil(now.getTime() / 3_600_000) * 3_600_000).toISOString(),
    // Hourly, because the 24-hour windows Google offers don't follow Pacific days.
    "aggregation.alignmentPeriod": "3600s",
    "aggregation.perSeriesAligner": "ALIGN_SUM",
    "aggregation.crossSeriesReducer": "REDUCE_SUM",
    "aggregation.groupByFields": "resource.label.method",
  });
  const body = await monitoring<SeriesResponse>(`projects/${projectId}/timeSeries`, await accessToken(account), params);
  return estimateCosts(countsByDay(body), dates);
}

let cached: { at: number; report: GoogleCosts } | null = null;

export async function getGoogleCosts(): Promise<GoogleCosts | null> {
  const settings = gcpSettings();
  if (!settings) return null;
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.report;
  const now = new Date();
  const today = pacificDate(now);
  const dates = costDates(today);
  let report: GoogleCosts | null = null;
  let billingError: string | null = null;
  try {
    const table = billingTable();
    if (table) {
      const { rows, currency } = await readBilling(table, settings, dates[0]);
      report = { ok: true, source: "billed", currency, billingError, ...summarizeCosts(rows, today) };
    }
  } catch (error) {
    billingError = error instanceof Error ? error.message : String(error);
  }
  try {
    report ??= { ok: true, source: "estimated", currency: "USD", billingError, ...summarizeCosts(await readEstimate(settings, dates, now), today) };
  } catch (error) {
    report = { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  cached = { at: Date.now(), report };
  return report;
}
