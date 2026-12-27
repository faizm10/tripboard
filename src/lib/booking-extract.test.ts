// @vitest-environment node
import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { routeModel } from "@/lib/agent/models";
import { extractBookings, UnreadableReplyError } from "./booking-extract";

const finish = vi.hoisted(() => vi.fn());
vi.mock("@/lib/agent/models", () => ({ routeModel: vi.fn() }));
vi.mock("@/lib/agent/runs", () => ({ startRun: async () => ({ id: null, finish }) }));

function answerWith(text: string, finishReason: "stop" | "length") {
  const model = new MockLanguageModelV4({
    doGenerate: async () => ({
      content: text ? [{ type: "text", text }] : [],
      finishReason: { unified: finishReason, raw: finishReason },
      usage: { inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 20, text: 5, reasoning: 15 } },
      warnings: [],
    }),
  });
  vi.mocked(routeModel).mockReturnValue({ model, label: "test", paid: false, maxOutputTokens: 100 });
}

describe("extractBookings", () => {
  beforeEach(() => finish.mockReset());
  const read = () => extractBookings({ text: "Hostal Sol, 17 to 19 March", trigger: "paste" });

  it("returns what the model found", async () => {
    answerWith('{"journeys":[],"hotels":[{"name":"Hostal Sol","checkIn":"2027-03-17","checkOut":"2027-03-19"}]}', "stop");
    expect((await read()).hotels).toHaveLength(1);
    expect(finish).toHaveBeenCalledWith(expect.objectContaining({ status: "succeeded" }));
  });

  it("accepts a clear answer that there are no bookings", async () => {
    answerWith('{"journeys":[],"hotels":[]}', "stop");
    expect(await read()).toEqual({ journeys: [], hotels: [] });
  });

  it.each([
    ["runs out of room while thinking", "", "length"],
    ["is cut off part way", '{"journeys":[{"mode":"bus"}', "length"],
    ["says nothing", "", "stop"],
  ] as const)("fails instead of reporting no bookings when the model %s", async (_label, text, reason) => {
    answerWith(text, reason);
    await expect(read()).rejects.toBeInstanceOf(UnreadableReplyError);
    expect(finish).toHaveBeenCalledWith(expect.objectContaining({ status: "failed" }));
  });
});
