import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ getDatabase: () => null }));

const { startRun } = await import("./runs");

describe("startRun", () => {
  it("still collects steps without a database and finishes quietly", async () => {
    const run = await startRun({ task: "extract", trigger: "test" });
    expect(run.id).toBeNull();
    run.tracer.step({ tool: "lookup", effect: "read", status: "ok", attempts: 1, ms: 5 });
    await expect(run.finish({ status: "succeeded" })).resolves.toBeUndefined();
    expect(run.tracer.summary()).toEqual({ steps: 1, failed: 0, ms: 5 });
  });
});
