// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const generateText = vi.fn();
vi.mock("ai", async (importOriginal) => ({ ...(await importOriginal<typeof import("ai")>()), generateText: (...args: unknown[]) => generateText(...args) }));
vi.mock("@/lib/assistant/choose-model", () => ({ chooseModel: async () => ({ languageModel: "mock-model" }) }));
vi.mock("@/lib/assistant/store", () => ({ recordUsage: vi.fn(async () => {}) }));
vi.mock("@/lib/db", () => ({ getDatabase: () => null }));

const { research } = await import("./agents");

const reply = (paths: unknown) => ({ text: JSON.stringify(paths), totalUsage: { inputTokens: 10, outputTokens: 20 }, response: { modelId: "mock-model" } });

beforeEach(() => {
  generateText.mockReset();
});

describe("research", () => {
  it("makes one model call with every research tool", async () => {
    generateText.mockResolvedValue(reply([[{ title: "Berlin → Prague", kind: "Transit", currency: "EUR" }]]));
    const paths = await research("user", "trip", "free", "Berlin to Prague in May");
    expect(generateText).toHaveBeenCalledTimes(1);
    expect(Object.keys(generateText.mock.calls[0][0].tools)).toEqual(expect.arrayContaining(["routes", "places"]));
    expect(paths[0][0].title).toBe("Berlin → Prague");
  });

  it("drops prices and sources the tools never returned", async () => {
    generateText.mockResolvedValue(reply([[{ title: "Hotel Kafka", kind: "Hotel", currency: "EUR", amount: 300, source: "https://made-up.example/kafka", checked: "2026-12-23" }]]));
    const [[stop]] = await research("user", "trip", "free", "Somewhere to stay in Prague");
    expect(stop.amount).toBeUndefined();
    expect(stop.source).toBeUndefined();
    expect(stop.checked).toBeUndefined();
  });

  it("passes model failures on to the caller", async () => {
    generateText.mockImplementation(async () => { throw new Error("rate limited"); });
    await expect(research("user", "trip", "free", "anything")).rejects.toThrow("rate limited");
  });
});
