import { describe, expect, it } from "vitest";
import { z } from "zod";
import { RetryableToolError, runAgentTool, type AgentToolSpec } from "./tool";
import { memoryTracer } from "./trace";

function spec(execute: AgentToolSpec<{ q: string }, { hits: number }>["execute"], overrides: Partial<AgentToolSpec<{ q: string }, { hits: number }>> = {}): AgentToolSpec<{ q: string }, { hits: number }> {
  return {
    name: "lookup",
    description: "Look something up",
    effect: "read",
    input: z.object({ q: z.string().min(1) }),
    output: z.object({ hits: z.number() }),
    timeoutMs: 200,
    idempotencyKey: ({ q }) => `lookup:${q}`,
    execute,
    ...overrides,
  };
}

describe("runAgentTool", () => {
  it("returns a validated result and traces one ok step", async () => {
    const tracer = memoryTracer();
    expect(await runAgentTool(spec(async () => ({ hits: 3 })), { q: "ramen" }, { tracer })).toEqual({ hits: 3 });
    expect(tracer.steps).toMatchObject([{ tool: "lookup", status: "ok", attempts: 1, idempotencyKey: "lookup:ramen" }]);
  });

  it("rejects invalid input without running the tool", async () => {
    let ran = false;
    const result = await runAgentTool(spec(async () => { ran = true; return { hits: 1 }; }), { q: "" });
    expect(result).toHaveProperty("error");
    expect(ran).toBe(false);
  });

  it("refuses output that doesn't match the schema", async () => {
    const tracer = memoryTracer();
    const result = await runAgentTool(spec(async () => ({ hits: "many" }) as never), { q: "x" }, { tracer });
    expect(result).toHaveProperty("error");
    expect(tracer.steps[0]).toMatchObject({ status: "error", error: "invalid output" });
  });

  it("retries a retryable failure, then succeeds", async () => {
    let calls = 0;
    const tracer = memoryTracer();
    const result = await runAgentTool(spec(async () => {
      calls++;
      if (calls === 1) throw new RetryableToolError("busy", 1);
      return { hits: 2 };
    }, { retries: 2 }), { q: "x" }, { tracer });
    expect(result).toEqual({ hits: 2 });
    expect(tracer.steps[0]).toMatchObject({ status: "ok", attempts: 2 });
  });

  it("doesn't retry an ordinary error", async () => {
    let calls = 0;
    const result = await runAgentTool(spec(async () => { calls++; throw new Error("bad request"); }, { retries: 3 }), { q: "x" });
    expect(calls).toBe(1);
    expect(result).toEqual({ error: "lookup failed: bad request" });
  });

  it("times out a slow tool and reports it", async () => {
    const tracer = memoryTracer();
    const result = await runAgentTool(spec(() => new Promise(() => {}), { timeoutMs: 20 }), { q: "x" }, { tracer });
    expect(result).toEqual({ error: "lookup took too long. Try again or narrow the request." });
    expect(tracer.steps[0]).toMatchObject({ status: "timeout" });
  });
});
