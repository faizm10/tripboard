// @vitest-environment node
import { it, expect, vi, afterEach } from "vitest";
import { POST } from "./route";
import { planChat } from "@/lib/planning/chatgpt";
import { getTrip } from "@/lib/demo-data";
import { getViewerTrip } from "@/lib/trips";
import { groundDraft, parseSearches, runSearches } from "@/lib/planning/chat-research";
import { routeInput, routes } from "@/lib/planning/research";

vi.mock("@/lib/auth", () => ({ getViewer: async () => ({ id: "me" }) }));
vi.mock("@/lib/assistant/choose-model", () => ({ chooseModel: vi.fn() }));
vi.mock("@/lib/planning/chatgpt", () => ({ localOrigin: () => "http://localhost:3001", planChat: vi.fn() }));
vi.mock("@/lib/trips", () => ({ getViewerTrip: vi.fn(), toTripViewer: vi.fn() }));
vi.mock("@/lib/planning/store", () => ({
  readBoard: async () => ({
    nodes: [{ id: "one", title: "Alternative A", note: "secret note", parent: null }],
    applied: [],
  }),
}));
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const query = { type: "route", region: "eu", from: "Istanbul", to: "Rome", date: "2027-08-28", time: "" };
function mockSchedule() {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json([{ name: "İstanbul Esenler", id: "TR-istanbul", country: "TR" }]))
    .mockResolvedValueOnce(Response.json([{ name: "Rome", id: "IT-roma", country: "IT" }]))
    .mockResolvedValueOnce(Response.json({ trips: [], nextDate: null }));
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
it("allows a blank Leave after and explains an empty timetable", async () => {
  const fetcher = mockSchedule();
  await expect(routes(routeInput.parse(query))).rejects.toThrow("No direct or one-change trip found");
  expect(JSON.parse(fetcher.mock.calls[2][1].body)).toEqual({
    originId: "TR-istanbul",
    destinationId: "IT-roma",
    date: "2027-08-28",
    region: "eu",
  });
  expect(routeInput.safeParse({ ...query, time: "27:45" }).success).toBe(false);
});
it("retains cited web results when a route has no match and limits searches", async () => {
  vi.stubEnv("FIRECRAWL_API_KEY", "");
  mockSchedule();
  const searches = parseSearches(
    JSON.stringify([query, query, { type: "web", query: "Rome hotels" }, { type: "web", query: "another" }]),
  );
  const result = await runSearches(searches, async () => [{ title: "Stay", url: "https://example.org/stay" }]);
  expect(result.sources.map((s) => s.label)).toEqual(["Roadblind · no matches", "Stay"]);
});
it("only keeps researched links and prices in generated drafts", () => {
  const text = JSON.stringify([
    ["unknown", "bus", "hotel"].map((title) => ({
      title,
      kind: "Idea",
      source: "https://example.org/" + title,
      amount: 10,
    })),
  ]);
  const [a, b, c] = groundDraft(
    text,
    new Set(["https://example.org/bus", "https://example.org/hotel"]),
    new Set(["https://example.org/hotel"]),
  )[0];
  expect(a.source).toBeUndefined();
  expect(b.amount).toBeUndefined();
  expect(c.amount).toBe(10);
});
function request(research = true) {
  return new Request("http://localhost:3001/api/planning/chat", {
    method: "POST",
    headers: { origin: "http://localhost:3001" },
    body: JSON.stringify({
      trip: "510aad06-752f-499e-88be-81baac6ac5c1",
      provider: "subscription",
      parent: null,
      draft: false,
      client: "mine",
      research,
      messages: [{ role: "user", content: "Look up Istanbul to Rome" }],
    }),
  });
}
function reply(text: string) {
  return { status: 200, stream: new Response(text).body! };
}
it("sends evidence and competing branches to the same connected account without sharing notes", async () => {
  vi.mocked(getViewerTrip).mockResolvedValue(getTrip("nyc-weekender"));
  mockSchedule();
  vi.mocked(planChat)
    .mockResolvedValueOnce(reply(JSON.stringify([query])))
    .mockResolvedValueOnce(reply("No direct route."));
  const res = await POST(request());
  expect(await res.text()).toBe("No direct route.");
  expect(planChat).toHaveBeenCalledTimes(2);
  const [user, client, context] = vi.mocked(planChat).mock.calls[1];
  expect([user, client]).toEqual(["me", "mine"]);
  expect(context).toContain("Alternative A");
  expect(context).toContain("No direct or one-change");
  expect(context).not.toContain("secret note");
});
it("skips search when disabled and checks membership first", async () => {
  vi.mocked(getViewerTrip).mockResolvedValueOnce(null).mockResolvedValueOnce(getTrip("nyc-weekender"));
  expect((await POST(request())).status).toBe(403);
  vi.mocked(planChat).mockResolvedValueOnce(reply("Hi"));
  expect(await (await POST(request(false))).text()).toBe("Hi");
  expect(planChat).toHaveBeenCalledTimes(1);
});
