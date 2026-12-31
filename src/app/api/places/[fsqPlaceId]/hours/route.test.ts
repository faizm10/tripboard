// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getDatabase, googleOpeningHours } = vi.hoisted(() => ({ getDatabase: vi.fn(), googleOpeningHours: vi.fn() }));
vi.mock("@/lib/db", () => ({ getDatabase }));
vi.mock("@/lib/google-maps", () => ({ googleOpeningHours }));

import { GET } from "./route";

type Row = { placeId: string; provider: string; weekdayDescriptions: string[] | null; regularHours: object[] | null; fetchedAt: Date };

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2027-01-04T12:00:00Z");
const MONDAY = "2027-01-04";
const TUESDAY = "2027-01-05";
const WEEK = ["Monday: 9:00 AM – 5:00 PM", "Tuesday: Closed"];
const SLOTS = [{ day: 1, open: "1000", close: "1800" }];

let row: Row | null;
const upsert = vi.fn();
const foursquare = vi.fn();

/** Just enough of Drizzle's chain for one select and one upsert, holding a single row. */
const database = {
  select: () => ({ from: () => ({ where: () => ({ limit: async () => (row ? [row] : []) }) }) }),
  insert: () => ({
    values: (values: Row) => ({
      onConflictDoUpdate: async ({ set }: { set: Partial<Row> }) => {
        upsert(values);
        row = row ? { ...row, ...set } : values;
      },
    }),
  }),
};

function saved(age: number, values: Partial<Row> = {}): Row {
  return { placeId: "p1", provider: "google", weekdayDescriptions: WEEK, regularHours: null, fetchedAt: new Date(NOW.getTime() - age), ...values };
}

async function hours(date = MONDAY, placeId = "p1") {
  const response = await GET(new Request(`https://trips.example/api/places/${placeId}/hours?date=${date}`), { params: Promise.resolve({ fsqPlaceId: placeId }) });
  return { status: response.status, cache: response.headers.get("Cache-Control"), body: await response.json() };
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubEnv("FOURSQUARE_API_KEY", "key");
  vi.stubGlobal("fetch", foursquare);
  vi.spyOn(console, "error").mockImplementation(() => {});
  row = null;
  getDatabase.mockReturnValue(database);
  googleOpeningHours.mockResolvedValue(WEEK);
  foursquare.mockImplementation(async () => Response.json({ hours: { regular: SLOTS } }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.resetAllMocks(); });

describe("GET /api/places/[id]/hours", () => {
  it("answers from a fresh row without asking a provider", async () => {
    row = saved(29 * DAY);
    expect(await hours()).toEqual({ status: 200, cache: "no-store", body: { status: "open", text: "Open 9:00 AM – 5:00 PM" } });
    expect(googleOpeningHours).not.toHaveBeenCalled();
    expect(foursquare).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it("saves the week once and uses it for any date", async () => {
    expect((await hours(MONDAY)).body.status).toBe("open");
    expect((await hours(TUESDAY)).body).toEqual({ status: "closed", text: "Closed on Tuesdays" });
    expect(googleOpeningHours).toHaveBeenCalledTimes(1);
    expect(row).toEqual(saved(0));
  });

  it("refetches a row that is 30 days old and moves its date forward", async () => {
    row = saved(30 * DAY, { weekdayDescriptions: ["Monday: Closed"] });
    expect((await hours()).body.text).toBe("Open 9:00 AM – 5:00 PM");
    expect(googleOpeningHours).toHaveBeenCalledTimes(1);
    expect(row).toEqual(saved(0));
  });

  it.each([["nothing", null], ["an empty list", []]])("falls back to Foursquare when Google has %s", async (_, answer) => {
    googleOpeningHours.mockResolvedValue(answer);
    row = saved(31 * DAY);
    expect((await hours()).body.text).toBe("Open 10 AM – 6 PM");
    expect(row).toEqual(saved(0, { provider: "foursquare", weekdayDescriptions: null, regularHours: SLOTS }));
    await hours();
    expect(foursquare).toHaveBeenCalledTimes(1);
  });

  it("doesn't save hours nobody knows", async () => {
    googleOpeningHours.mockRejectedValue(new Error("offline"));
    foursquare.mockImplementation(async () => Response.json({ hours: { regular: [] } }));
    expect((await hours()).body).toEqual({ status: "unknown", text: "" });
    expect(upsert).not.toHaveBeenCalled();
  });

  it("still works live when the database is missing or failing", async () => {
    getDatabase.mockReturnValue(null);
    expect((await hours()).body.status).toBe("open");
    getDatabase.mockImplementation(() => { throw new Error("relation \"place_hours\" does not exist"); });
    expect((await hours()).body.status).toBe("open");
    expect(googleOpeningHours).toHaveBeenCalledTimes(2);
  });

  it("never looks up or saves a demo place", async () => {
    expect((await hours(MONDAY, "demo-joes-pizza")).body.status).toBe("unknown");
    expect(getDatabase).not.toHaveBeenCalled();
    expect(googleOpeningHours).not.toHaveBeenCalled();
    expect(foursquare).not.toHaveBeenCalled();
  });

  it("asks for a real date", async () => {
    expect((await hours("tomorrow")).status).toBe(400);
  });
});
