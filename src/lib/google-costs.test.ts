import { describe, expect, it } from "vitest";
import { billedRows, billingTable, costDates, countsByDay, estimateCosts, summarizeCosts } from "@/lib/google-costs";

const GET_PLACE = "google.maps.places.v1.Places.GetPlace";
const PHOTO = "google.maps.places.v1.Places.GetPhotoMedia";
const HOURS = "Opening hours (Place Details Enterprise)";

describe("costDates", () => {
  it("runs from the first of last month through today, across a new year", () => {
    const dates = costDates("2027-01-02");
    expect([dates[0], dates.at(-1), dates.length]).toEqual(["2026-12-01", "2027-01-02", 33]);
  });
});

describe("countsByDay", () => {
  it("puts each hour on its Pacific day", () => {
    const point = (endTime: string, value: string) => ({ interval: { endTime }, value: { int64Value: value } });
    const days = countsByDay({ timeSeries: [{ metric: { labels: {} }, resource: { labels: { method: PHOTO } }, points: [point("2026-12-02T09:00:00Z", "5"), point("2026-12-02T08:00:00Z", "2"), point("2026-12-02T07:00:00Z", "1")] }] });
    expect(Object.fromEntries(days)).toEqual({ "2026-12-01": { [PHOTO]: 3 }, "2026-12-02": { [PHOTO]: 5 } });
  });
});

describe("estimateCosts", () => {
  it("charges only past the free allowance, which starts again each month", () => {
    const days = new Map<string, Record<string, number>>([
      ["2026-12-01", { [GET_PLACE]: 900, [PHOTO]: 100 }],
      ["2026-12-02", { [GET_PLACE]: 1_000, [PHOTO]: 200 }],
      ["2027-01-01", { [GET_PLACE]: 1_000 }],
    ]);
    const rows = estimateCosts(days, costDates("2027-01-01"));
    expect(rows.filter((row) => row.name === HOURS)).toEqual([
      { date: "2026-12-01", name: HOURS, calls: 800, cost: 0 },
      { date: "2026-12-02", name: HOURS, calls: 800, cost: 12 },
      { date: "2027-01-01", name: HOURS, calls: 1_000, cost: 0 },
    ]);
  });

  it("matches the December 2026 bill of 1,540 hours and 1,165 photo calls", () => {
    const rows = estimateCosts(new Map([["2026-12-01", { [GET_PLACE]: 1_540 + 1_165, [PHOTO]: 1_165 }]]), ["2026-12-01"]);
    expect(rows.map((row) => row.cost)).toEqual([10.8, 1.155]);
  });

  it("never counts a day with more photos than lookups as negative", () => {
    const days = new Map<string, Record<string, number>>([["2026-12-01", { [GET_PLACE]: 10 }], ["2026-12-02", { [PHOTO]: 5 }], ["2026-12-03", { [GET_PLACE]: 7 }]]);
    const hours = estimateCosts(days, costDates("2026-12-03")).filter((row) => row.name === HOURS);
    expect(hours.map((row) => row.calls)).toEqual([10, 2]);
  });
});

describe("summarizeCosts", () => {
  it("compares this month with the same days last month", () => {
    const row = (date: string, cost: number, name = "Photos") => ({ date, name, calls: cost * 10, cost });
    const summary = summarizeCosts([row("2026-11-30", 99), row("2026-12-01", 4), row("2026-12-03", 6), row("2027-01-02", 1), row("2027-01-01", 2, "Search")], "2027-01-02");
    expect(summary.current).toEqual({ calls: 30, cost: 3 });
    expect(summary.previous).toEqual({ calls: 40, cost: 4 });
    expect(summary.previousFullMonth).toEqual({ calls: 100, cost: 10 });
    expect(summary.lines.map((line) => [line.name, line.current.cost, line.previous.cost])).toEqual([["Photos", 1, 4], ["Search", 2, 0]]);
    expect(summary.daily).toHaveLength(33);
    expect(summary.daily.at(-1)).toEqual({ date: "2027-01-02", cost: 1 });
  });
});

describe("billing export", () => {
  it("accepts only a plain table name", () => {
    expect(billingTable("tripboard-ops.billing_export.gcp_billing_export_v1_01FDCD")).toBe("tripboard-ops.billing_export.gcp_billing_export_v1_01FDCD");
    expect(() => billingTable("a.b.c` WHERE 1=1 --")).toThrow("project.dataset.table");
  });

  it("reads BigQuery's rows and the account's currency", () => {
    const body = { jobComplete: true, rows: [{ f: [{ v: "2026-12-05" }, { v: "Places API Place Details Enterprise" }, { v: "1540" }, { v: "15.38" }, { v: "CAD" }] }] };
    expect(billedRows(body)).toEqual({ rows: [{ date: "2026-12-05", name: "Places API Place Details Enterprise", calls: 1540, cost: 15.38 }], currency: "CAD" });
  });
});
