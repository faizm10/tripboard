// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { describeTrip } from "@/lib/assistant/context";
import { assistantModels, DEFAULT_ASSISTANT_MODELS, shortModelName } from "@/lib/assistant/models";
import { createAssistantTools, knownSearchResults, type AssistantMessage } from "@/lib/assistant/tools";
import { getTrip } from "@/lib/demo-data";
import type { PlaceSearchResult } from "@/lib/types";

vi.mock("@/lib/place-search", () => ({
  searchPlaces: vi.fn(async () => ({
    ok: true,
    demo: true,
    results: [
      { fsqPlaceId: "g-1", name: "Corner Bistro", address: "331 W 4th St", neighborhood: "West Village", coordinates: [-74.003, 40.738], category: "Eat" },
      { fsqPlaceId: "g-2", name: "Joe's Pizza", address: "7 Carmine St", neighborhood: "West Village", coordinates: [-74.002, 40.730], category: "Eat" },
    ] satisfies PlaceSearchResult[],
  })),
}));

const execOptions = { toolCallId: "call", messages: [] } as never;

function createTools(known = new Map<string, PlaceSearchResult>()) {
  const tools = createAssistantTools(getTrip("nyc-weekender"), known);
  return {
    search: async (input: { query: string; near?: string }) => {
      const output = await tools.search_places.execute!(input, execOptions);
      return output as Exclude<typeof output, AsyncIterable<unknown>>;
    },
    suggest: async (input: { picks: Array<{ id: string; reason: string; day?: string }> }) => {
      const output = await tools.suggest_places.execute!(input, execOptions);
      return output as Exclude<typeof output, AsyncIterable<unknown>>;
    },
  };
}

afterEach(() => vi.unstubAllEnvs());

describe("assistant models", () => {
  it("uses the free defaults when OPENROUTER_MODELS is unset", () => {
    expect(assistantModels("")).toEqual([...DEFAULT_ASSISTANT_MODELS]);
  });

  it("reads a comma separated override, trimming, de-duplicating and capping it", () => {
    expect(assistantModels(" a/one:free, b/two:free ,a/one:free,, c/three, d/four")).toEqual(["a/one:free", "b/two:free", "c/three"]);
  });

  it("shortens model ids for the panel footnote", () => {
    expect(shortModelName("google/gemma-4-31b-it:free")).toBe("gemma-4-31b-it");
    expect(shortModelName(undefined)).toBe("");
  });
});

describe("trip brief", () => {
  it("lists the trip, its saved places and its day plan", () => {
    const trip = getTrip("nyc-weekender");
    const brief = describeTrip(trip);
    expect(brief).toContain(`Trip: ${trip.title}`);
    for (const place of trip.places) expect(brief).toContain(place.name);
    if (trip.places.some((place) => place.plannedDate)) expect(brief).toContain("Day plan:");
  });
});

describe("assistant tools", () => {
  it("gives search results short ids that suggest_places resolves to full places", async () => {
    const tools = createTools();
    const search = await tools.search({ query: "burgers" });
    expect(search.results.map((result) => result.id)).toEqual(["p1", "p2"]);

    const day = getTrip("nyc-weekender").startDate || undefined;
    const suggested = await tools.suggest({ picks: [{ id: "p2", reason: "Classic slice", day }, { id: "p9", reason: "made up" }] });
    expect(suggested.places).toHaveLength(1);
    expect(suggested.places[0]).toMatchObject({ fsqPlaceId: "g-2", name: "Joe's Pizza", reason: "Classic slice", plannedDate: day ?? null });
    expect(suggested.note).toContain("p9");
  });

  it("ignores a suggested day outside the trip", async () => {
    const tools = createTools();
    await tools.search({ query: "pizza" });
    const suggested = await tools.suggest({ picks: [{ id: "p1", reason: "x", day: "1999-01-01" }] });
    expect(suggested.places[0].plannedDate).toBeNull();
  });

  it("recovers search ids from earlier turns in the chat history", () => {
    const place = { id: "p4", fsqPlaceId: "g-4", name: "Katz's", address: "205 E Houston St", neighborhood: "LES", coordinates: [-73.987, 40.722], category: "Eat" };
    const messages = [{
      id: "m1",
      role: "assistant",
      parts: [{ type: "tool-search_places", toolCallId: "c1", state: "output-available", input: { query: "deli" }, output: { query: "deli", near: "NYC", results: [place] } }],
    }] as unknown as AssistantMessage[];
    expect(knownSearchResults(messages).get("p4")).toMatchObject({ fsqPlaceId: "g-4" });
  });
});

describe("saved chat helpers", () => {
  it("titles a chat after the first question, trimmed for the list", async () => {
    const { conversationTitle } = await import("@/lib/assistant/store");
    const ask = (text: string) => [{ id: "u", role: "user", parts: [{ type: "text", text }] }] as unknown as AssistantMessage[];
    expect(conversationTitle(ask("  plan   day one  "))).toBe("plan day one");
    expect(conversationTitle(ask("x".repeat(120)))).toHaveLength(78);
    expect(conversationTitle([])).toBe("New chat");
  });

  it("falls back to defaults when there is no database", async () => {
    vi.stubEnv("DATABASE_URL", "");
    const store = await import("@/lib/assistant/store");
    expect(await store.getSaveConversations("user")).toBe(false);
    expect(await store.listConversations("user")).toEqual([]);
    expect(await store.getUsageSummary("user")).toMatchObject({ replies30d: 0, models: [] });
  });
});

describe("map suggestions", () => {
  it("letters each suggested place once, in the order the chat suggested them", async () => {
    const { collectSuggestions } = await import("@/lib/assistant/suggestions");
    const pick = (fsqPlaceId: string) => ({ fsqPlaceId, name: fsqPlaceId, address: "", neighborhood: "", coordinates: [0, 0] as [number, number], category: "Eat" as const, reason: "", plannedDate: null, alreadyInTrip: false });
    const reply = (places: ReturnType<typeof pick>[]) => ({
      id: crypto.randomUUID(),
      role: "assistant",
      parts: [{ type: "tool-suggest_places", toolCallId: "c", state: "output-available", input: { picks: [] }, output: { places } }],
    }) as unknown as AssistantMessage;
    const suggestions = collectSuggestions([reply([pick("a"), pick("b")]), reply([pick("b"), pick("c")])]);
    expect(suggestions.map((item) => [item.fsqPlaceId, item.label])).toEqual([["a", "A"], ["b", "B"], ["c", "C"]]);
  });

  it("measures picks from the hotel booked on their day", async () => {
    const { nearestHotel, formatDistance } = await import("@/lib/assistant/suggestions");
    const hotels = [
      { id: "1", name: "Busan Stay", address: "", coordinates: [129.04, 35.11] as [number, number], startDate: "2027-05-02", endDate: "2027-05-05" },
      { id: "2", name: "Seoul Stay", address: "", coordinates: [126.98, 37.56] as [number, number], startDate: "2027-05-06", endDate: "2027-05-12" },
    ];
    expect(nearestHotel([126.99, 37.56], hotels, "2027-05-07")?.name).toBe("Seoul Stay");
    expect(nearestHotel([129.05, 35.11], hotels, null)?.name).toBe("Busan Stay");
    expect(formatDistance(420)).toBe("400 m");
    expect(formatDistance(2400)).toBe("2.4 km");
    const { hotelDistanceLabel } = await import("@/lib/assistant/suggestions");
    expect(hotelDistanceLabel({ name: "Seoul Stay", meters: 1200 })).toBe("1.2 km from Seoul Stay");
    expect(hotelDistanceLabel({ name: "Busan Stay", meters: 332_000 })).toBe("");
  });
});

describe("propose_changes", () => {
  it("resolves searched places, drops off-trip days, and converts amounts to cents", async () => {
    const trip = getTrip("nyc-weekender");
    const known = new Map<string, PlaceSearchResult>();
    const tools = createAssistantTools(trip, known);
    await tools.search_places.execute!({ query: "pizza" }, execOptions);
    const day = trip.startDate!;
    const output = await tools.propose_changes.execute!({
      summary: "Day one",
      places: [{ id: "p1", day, note: "Lunch at 1pm" }, { id: "p99" }],
      dayNotes: [{ day, note: "Early start" }, { day: "1999-01-01", note: "Not on the trip" }],
      agenda: "  ## Hotels\n- [ ] Book  ",
      expenses: [{ title: "Hotel", amount: 700.5, currency: "cad", paidBy: "Ana" }],
    }, execOptions) as Exclude<Awaited<ReturnType<NonNullable<typeof tools.propose_changes.execute>>>, AsyncIterable<unknown>>;
    expect(output.places).toHaveLength(1);
    expect(output.places[0]).toMatchObject({ name: "Corner Bistro", plannedDate: day, note: "Lunch at 1pm" });
    expect(output.dayNotes).toEqual([{ day, note: "Early start" }]);
    expect(output.agenda).toBe("## Hotels\n- [ ] Book");
    expect(output.expenses).toEqual([{ title: "Hotel", amountCents: 70050, currency: "CAD", paidBy: "Ana", day: null }]);
    expect(output.note).toContain("p99");
  });
});

describe("assistantInstructions itinerary checks", () => {
  it("lists conflicts Tripboard found so the assistant can raise them", async () => {
    const { assistantInstructions } = await import("@/lib/assistant/context");
    const { demoTrips } = await import("@/lib/demo-data");
    const trip = {
      ...demoTrips[0],
      hotels: [
        { id: "a", name: "Jane", address: "", coordinates: [0, 0] as [number, number], startDate: "2026-04-10", endDate: "2026-04-11" },
        { id: "b", name: "Ace", address: "", coordinates: [0, 0] as [number, number], startDate: "2026-04-11", endDate: "2026-04-12" },
      ],
    };
    const text = assistantInstructions(trip, "2026-04-01");
    expect(text).toContain("<itinerary_checks>");
    expect(text).toContain("booked at both Jane and Ace");
  });

  it("leaves the section out when nothing conflicts", async () => {
    const { assistantInstructions } = await import("@/lib/assistant/context");
    const { demoTrips } = await import("@/lib/demo-data");
    expect(assistantInstructions({ ...demoTrips[0], flights: [], hotels: [] }, "2026-04-01")).not.toContain("<itinerary_checks>");
  });
});

describe("describeTrip group decisions", () => {
  it("lists settled decisions so revisions keep them", () => {
    const text = describeTrip({ ...getTrip("nyc-weekender"), decisions: [{ id: "d1", text: "No flights before 8am", createdBy: "a", createdByName: "Ana", createdAt: "2026-12-23T00:00:00Z" }] });
    expect(text).toContain("Decided by the group");
    expect(text).toContain("- No flights before 8am");
  });
});
