/**
 * What an agent run did, step by step. Tools report here so a run can be inspected, costed and
 * shown back to people ("what TripGuard checked") without logging message content.
 */
export type ToolEffect = "read" | "draft" | "external";

export type TraceStep = {
  tool: string;
  effect: ToolEffect;
  status: "ok" | "error" | "timeout";
  attempts: number;
  ms: number;
  idempotencyKey?: string;
  error?: string;
};

export type Tracer = { step(step: TraceStep): void };

/** Collects steps in memory. A persisted tracer can wrap this and write the steps when the run ends. */
export function memoryTracer() {
  const steps: TraceStep[] = [];
  return {
    steps,
    step(step: TraceStep) {
      steps.push(step);
    },
    summary() {
      const failed = steps.filter((step) => step.status !== "ok").length;
      return { steps: steps.length, failed, ms: steps.reduce((total, step) => total + step.ms, 0) };
    },
  };
}

export const noopTracer: Tracer = { step() {} };
