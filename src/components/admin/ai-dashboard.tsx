import Link from "next/link";
import type { RunStats } from "@/lib/agent/run-stats";

type FeatureRow = { feature: string; label: string; enabled: boolean };

const number = new Intl.NumberFormat("en");

export function formatCost(value: number | null) {
  if (value == null) return "—";
  if (value > 0 && value < 0.01) return "< $0.01";
  return `$${value.toFixed(2)}`;
}

const seconds = (value: number | null) => (value == null ? "—" : `${value.toFixed(1)} s`);
const rangeLabel = (days: number) => (days === 1 ? "24 h" : `${days} d`);

/** Agent runs, tokens and cost by task and model, plus which TripGuard parts are switched on. */
export function AiDashboard({ days, features, ranges, stats }: { days: number; features: FeatureRow[]; ranges: number[]; stats: RunStats | null }) {
  const totals = stats?.totals;
  return <>
    <header className="admin-heading admin-list-heading">
      <div><p className="eyebrow">Agents</p><h1>AI runs and cost</h1></div>
      <nav className="admin-ai-range" aria-label="Time range">
        {ranges.map((range) => <Link aria-current={range === days ? "page" : undefined} className={range === days ? "active" : undefined} href={`/admin/ai?days=${range}`} key={range}>{rangeLabel(range)}</Link>)}
      </nav>
    </header>
    <section className="admin-metrics" aria-label="AI summary">
      <article className="admin-metric"><p>Runs</p><strong>{number.format(totals?.runs ?? 0)}</strong><small>{totals?.failed ? `${number.format(totals.failed)} failed` : "none failed"}</small></article>
      <article className="admin-metric"><p>Tokens in</p><strong>{number.format(totals?.inputTokens ?? 0)}</strong><small>prompt</small></article>
      <article className="admin-metric"><p>Tokens out</p><strong>{number.format(totals?.outputTokens ?? 0)}</strong><small>completion</small></article>
      <article className="admin-metric"><p>Cost</p><strong>{formatCost(totals?.cost ?? null)}</strong><small>{totals?.unpriced ? `${number.format(totals.unpriced)} runs unpriced` : "from AGENT_MODEL_PRICES"}</small></article>
    </section>
    <section className="admin-ai-grid">
      <article className="admin-card">
        <div className="admin-card-heading"><div><p className="eyebrow">Last {days === 1 ? "24 hours" : `${days} days`}</p><h2>By task and model</h2></div></div>
        {stats?.rows.length ? <div className="admin-ai-table"><table>
          <thead><tr><th scope="col">Task</th><th scope="col">Model</th><th scope="col">Runs</th><th scope="col">Failed</th><th scope="col">Tokens in</th><th scope="col">Tokens out</th><th scope="col">Avg time</th><th scope="col">Cost</th></tr></thead>
          <tbody>{stats.rows.map((row) => <tr key={`${row.task}:${row.model}`}>
            <td>{row.task}</td><td><code>{row.model || "—"}</code></td><td>{number.format(row.runs)}</td><td>{number.format(row.failed)}</td>
            <td>{number.format(row.inputTokens)}</td><td>{number.format(row.outputTokens)}</td><td>{seconds(row.avgSeconds)}</td><td>{formatCost(row.cost)}</td>
          </tr>)}</tbody>
        </table></div> : <p className="admin-empty">{stats ? "No agent runs in this range." : "Run history isn't available: no database, or the 0027 migration hasn't run."}</p>}
      </article>
      <article className="admin-card">
        <div className="admin-card-heading"><div><p className="eyebrow">TRIPBOARD_DISABLE</p><h2>Kill switches</h2></div></div>
        <ul className="admin-ai-flags">{features.map((row) => <li key={row.feature}><span className={row.enabled ? "on" : "off"}>{row.enabled ? "On" : "Off"}</span> {row.label}</li>)}</ul>
        <p className="admin-ai-note">To switch a part off, add its name ({features.map((row) => row.feature).join(", ")}) or “all” to TRIPBOARD_DISABLE, comma-separated, and redeploy.</p>
      </article>
    </section>
  </>;
}
