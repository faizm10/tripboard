// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTrip } from "@/lib/demo-data";

const { feedOwner, getViewerTrip } = vi.hoisted(() => ({ feedOwner: vi.fn(), getViewerTrip: vi.fn() }));
vi.mock("@/lib/db", () => ({ getDatabase: () => ({}) }));
vi.mock("@/lib/calendar-feed", async (original) => ({ ...(await original<typeof import("@/lib/calendar-feed")>()), feedOwner }));
vi.mock("@/lib/trips", async (original) => ({ ...(await original<typeof import("@/lib/trips")>()), getViewerTrip }));

import { feedPath, newFeedToken } from "@/lib/calendar-feed";
import { GET } from "./route";

const fetchFeed = (path: string) => GET(new Request(`https://trips.example${path}`), { params: Promise.resolve({ file: path.split("/").at(-1)!.split("?")[0] }) });

beforeEach(() => {
  feedOwner.mockResolvedValue({ tripId: "t1", viewer: { id: "u1", name: "Ana" } });
  getViewerTrip.mockResolvedValue(getTrip("nyc-weekender"));
});
afterEach(() => vi.clearAllMocks());

describe("GET /api/calendar/[file]", () => {
  it("serves the trip of whoever made the link, uncached", async () => {
    const token = newFeedToken();
    const response = await fetchFeed(feedPath(token));
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("text/calendar");
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(feedOwner).toHaveBeenCalledWith(expect.anything(), token);
    expect(getViewerTrip).toHaveBeenCalledWith("t1", expect.objectContaining({ id: "u1" }));
  });

  it("gives one event when asked for the whole trip", async () => {
    const body = await (await fetchFeed(`${feedPath(newFeedToken())}?view=trip`)).text();
    expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  });

  it("is gone for malformed, replaced or former members' links", async () => {
    expect((await fetchFeed("/api/calendar/guess.ics")).status).toBe(404);
    expect(feedOwner).not.toHaveBeenCalled();
    feedOwner.mockResolvedValue(null);
    expect((await fetchFeed(feedPath(newFeedToken()))).status).toBe(404);
    expect(getViewerTrip).not.toHaveBeenCalled();
  });
});
