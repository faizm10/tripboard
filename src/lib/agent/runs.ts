import { eq } from "drizzle-orm";
import { getDatabase } from "@/lib/db";
import { agentRuns } from "@/lib/db/schema";
import { memoryTracer, type Tracer } from "./trace";

export type RunStart = { task: string; trigger: string; tripId?: string | null; userId?: string | null; workflowRunId?: string };
export type RunEnd = { status: "succeeded" | "failed"; model?: string; inputTokens?: number; outputTokens?: number; error?: string };

/**
 * Records an agent run from start to finish. Steps are collected in memory and written once at the
 * end. Recording never breaks the run it describes: without a database, or before the migration,
 * the recorder still collects steps and simply doesn't persist them.
 */
export async function startRun(start: RunStart): Promise<{ id: string | null; tracer: Tracer & ReturnType<typeof memoryTracer>; finish: (end: RunEnd) => Promise<void> }> {
  const tracer = memoryTracer();
  const db = getDatabase();
  let id: string | null = null;
  if (db) {
    try {
      const [row] = await db
        .insert(agentRuns)
        .values({ task: start.task, trigger: start.trigger, tripId: start.tripId ?? null, userId: start.userId ?? null, workflowRunId: start.workflowRunId })
        .returning({ id: agentRuns.id });
      id = row?.id ?? null;
    } catch (error) {
      console.warn("[agent] couldn't record the run start", error);
    }
  }
  return {
    id,
    tracer,
    async finish(end: RunEnd) {
      if (!db || !id) return;
      try {
        await db
          .update(agentRuns)
          .set({
            status: end.status,
            model: end.model ?? "",
            inputTokens: end.inputTokens ?? 0,
            outputTokens: end.outputTokens ?? 0,
            steps: tracer.steps,
            error: end.error?.slice(0, 500) ?? null,
            finishedAt: new Date(),
          })
          .where(eq(agentRuns.id, id));
      } catch (error) {
        console.warn("[agent] couldn't record the run end", error);
      }
    },
  };
}
