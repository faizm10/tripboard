// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { modelPrices, usageCost } from "./costs";
import { totalStats, type RunStatRow } from "./run-stats";

vi.mock("@/lib/db", () => ({ getDatabase: () => null }));

const prices = { "anthropic/claude-haiku-5.5": { input: 1, output: 5 } };

describe("modelPrices", () => {
  it("parses the JSON map and ignores bad values", () => {
    expect(modelPrices('{"a/b":{"input":2,"output":8}}')).toEqual({ "a/b": { input: 2, output: 8 } });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(modelPrices("not json")).toEqual({});
    expect(modelPrices('{"a/b":{"input":-1,"output":1}}')).toEqual({});
    expect(modelPrices(undefined)).toEqual({});
  });
});

describe("usageCost", () => {
  it("prices tokens per million", () => {
    expect(usageCost("anthropic/claude-haiku-5.5", 1_000_000, 200_000, prices)).toBeCloseTo(2);
  });

  it("matches a model with or without its provider prefix", () => {
    expect(usageCost("claude-haiku-5.5", 1_000_000, 0, prices)).toBeCloseTo(1);
  });

  it("costs free models nothing and unknown models null", () => {
    expect(usageCost("meta-llama/llama-4:free", 5000, 5000, {})).toBe(0);
    expect(usageCost("someone/unknown", 5000, 5000, prices)).toBeNull();
  });
});

describe("totalStats", () => {
  const row = (cost: number | null, runs = 2): RunStatRow => ({ task: "plan", model: "m", runs, failed: 1, inputTokens: 100, outputTokens: 50, avgSeconds: 3, cost });

  it("adds priced rows and counts unpriced runs", () => {
    expect(totalStats([row(0.5), row(null, 3)])).toEqual({ runs: 5, failed: 2, inputTokens: 200, outputTokens: 100, cost: 0.5, unpriced: 3 });
  });

  it("leaves cost unknown when nothing is priced", () => {
    expect(totalStats([row(null)]).cost).toBeNull();
    expect(totalStats([])).toMatchObject({ runs: 0, cost: null });
  });
});
