import { and, gte, sql } from "drizzle-orm";
import { getDatabase } from "@/lib/db";
import { agentRuns } from "@/lib/db/schema";
import { modelPrices, usageCost } from "./costs";

export type RunStatRow = { task: string; model: string; runs: number; failed: number; inputTokens: number; outputTokens: number; avgSeconds: number | null; cost: number | null };
export type RunStats = { days: number; rows: RunStatRow[]; totals: { runs: number; failed: number; inputTokens: number; outputTokens: number; cost: number | null; unpriced: number } };

/** Adds up rows; total cost is null only when nothing could be priced, and `unpriced` counts the rest. */
export function totalStats(rows: RunStatRow[]): RunStats["totals"] {
  const priced = rows.filter((row) => row.cost != null);
  return {
    runs: rows.reduce((sum, row) => sum + row.runs, 0),
    failed: rows.reduce((sum, row) => sum + row.failed, 0),
    inputTokens: rows.reduce((sum, row) => sum + row.inputTokens, 0),
    outputTokens: rows.reduce((sum, row) => sum + row.outputTokens, 0),
    cost: priced.length ? priced.reduce((sum, row) => sum + (row.cost ?? 0), 0) : null,
    unpriced: rows.filter((row) => row.cost == null).reduce((sum, row) => sum + row.runs, 0),
  };
}

/** Agent runs by task and model over the last `days` days, with tokens, failures, speed and cost. */
export async function getRunStats(days: number): Promise<RunStats | null> {
  const db = getDatabase();
  if (!db) return null;
  try {
    const since = new Date(Date.now() - days * 86_400_000);
    const rows = await db
      .select({
        task: agentRuns.task,
        model: agentRuns.model,
        runs: sql<number>`count(*)::int`,
        failed: sql<number>`count(*) filter (where ${agentRuns.status} = 'failed')::int`,
        inputTokens: sql<number>`coalesce(sum(${agentRuns.inputTokens}), 0)::int`,
        outputTokens: sql<number>`coalesce(sum(${agentRuns.outputTokens}), 0)::int`,
        avgSeconds: sql<number | null>`avg(extract(epoch from (${agentRuns.finishedAt} - ${agentRuns.startedAt})))::float`,
      })
      .from(agentRuns)
      .where(and(gte(agentRuns.startedAt, since)))
      .groupBy(agentRuns.task, agentRuns.model)
      .orderBy(sql`count(*) desc`);
    const prices = modelPrices();
    const withCost = rows.map((row) => ({ ...row, cost: usageCost(row.model, row.inputTokens, row.outputTokens, prices) }));
    return { days, rows: withCost, totals: totalStats(withCost) };
  } catch (error) {
    if (/relation .* does not exist/i.test(error instanceof Error ? `${error.message} ${error.cause ?? ""}` : String(error))) return { days, rows: [], totals: totalStats([]) };
    throw error;
  }
}
