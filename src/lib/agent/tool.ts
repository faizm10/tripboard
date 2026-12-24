import type { Tool } from "ai";
import type { z } from "zod";
import { noopTracer, type ToolEffect, type Tracer } from "./trace";

/** Thrown by a tool for a failure worth another attempt (rate limits, timeouts, 5xx). */
export class RetryableToolError extends Error {
  constructor(message: string, readonly retryAfterMs = 0) {
    super(message);
    this.name = "RetryableToolError";
  }
}

export type AgentToolSpec<Input, Output> = {
  name: string;
  description: string;
  /** read: looks things up. draft: proposes a change for review. external: reaches outside Tripboard. */
  effect: ToolEffect;
  input: z.ZodType<Input>;
  /** Checked on every result, so a tool can't hand the model something malformed. */
  output: z.ZodType<Output>;
  timeoutMs: number;
  /** Extra attempts after the first, only for RetryableToolError. */
  retries?: number;
  /** A stable key for the call, so a replayed run can reuse a result instead of repeating it. */
  idempotencyKey?: (input: Input) => string;
  execute: (input: Input, context: { signal: AbortSignal }) => Promise<Output>;
};

/** What the model sees when a tool fails: a short reason it can act on, never a stack trace. */
export type ToolFailure = { error: string };

const BACKOFF_MS = 400;

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(signal.reason);
    }, { once: true });
  });
}

function withTimeout<T>(work: (signal: AbortSignal) => Promise<T>, timeoutMs: number, outer?: AbortSignal) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = outer ? AbortSignal.any([outer, timeout]) : timeout;
  return Promise.race([
    work(signal),
    new Promise<never>((_, reject) => {
      if (signal.aborted) reject(signal.reason);
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    }),
  ]);
}

/** Checked by name: the abort reason's DOMException can come from another realm (jsdom, workers). */
function isTimeout(error: unknown) {
  const name = typeof error === "object" && error !== null && "name" in error ? String(error.name) : "";
  return name === "TimeoutError" || name === "AbortError";
}

/**
 * Runs a tool call with a timeout, bounded retries and output validation, and reports one trace
 * step. Failures come back as `{ error }` so the model can recover instead of the stream dying.
 */
export async function runAgentTool<Input, Output>(
  spec: AgentToolSpec<Input, Output>,
  rawInput: unknown,
  { tracer = noopTracer, signal }: { tracer?: Tracer; signal?: AbortSignal } = {},
): Promise<Output | ToolFailure> {
  const started = Date.now();
  const parsed = spec.input.safeParse(rawInput);
  const idempotencyKey = parsed.success ? spec.idempotencyKey?.(parsed.data) : undefined;
  const report = (status: "ok" | "error" | "timeout", attempts: number, error?: string) =>
    tracer.step({ tool: spec.name, effect: spec.effect, status, attempts, ms: Date.now() - started, idempotencyKey, error });
  if (!parsed.success) {
    report("error", 0, "invalid input");
    return { error: "Those tool arguments weren't valid. Check the fields and try again." };
  }
  const maxAttempts = 1 + Math.max(0, spec.retries ?? 0);
  for (let attempt = 1; ; attempt++) {
    try {
      const result = await withTimeout((inner) => spec.execute(parsed.data, { signal: inner }), spec.timeoutMs, signal);
      const checked = spec.output.safeParse(result);
      if (!checked.success) {
        report("error", attempt, "invalid output");
        return { error: `${spec.name} returned something unexpected. Try a different request.` };
      }
      report("ok", attempt);
      return checked.data;
    } catch (error) {
      if (signal?.aborted) throw error;
      const retryable = error instanceof RetryableToolError || isTimeout(error);
      if (retryable && attempt < maxAttempts) {
        const delay = error instanceof RetryableToolError && error.retryAfterMs ? error.retryAfterMs : BACKOFF_MS * 2 ** (attempt - 1);
        await wait(delay, signal ?? new AbortController().signal);
        continue;
      }
      if (isTimeout(error)) {
        report("timeout", attempt, "timed out");
        return { error: `${spec.name} took too long. Try again or narrow the request.` };
      }
      report("error", attempt, error instanceof Error ? error.message.slice(0, 200) : "failed");
      return { error: error instanceof RetryableToolError ? `${spec.name} is busy right now. Try again shortly.` : `${spec.name} failed: ${error instanceof Error ? error.message.slice(0, 160) : "unknown error"}` };
    }
  }
}

/**
 * Turns a spec into an AI SDK tool that runs through runAgentTool. `tool()` is an identity helper
 * whose overloads can't follow a generic output, so the tool object is built directly.
 */
export function agentTool<Input, Output>(spec: AgentToolSpec<Input, Output>, tracer?: Tracer): Tool<Input, Output | ToolFailure> {
  const definition = {
    description: spec.description,
    inputSchema: spec.input,
    execute: (input: Input, options?: { abortSignal?: AbortSignal }) => runAgentTool(spec, input, { tracer, signal: options?.abortSignal }),
  };
  return definition as unknown as Tool<Input, Output | ToolFailure>;
}
