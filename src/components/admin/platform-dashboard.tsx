import { Activity, Cloud, Database, Eye, Rocket } from "lucide-react";
import { formatUptime } from "@/components/admin/status-board";
import type { DatabaseStats } from "@/lib/admin";
import type { GcpAnalytics } from "@/lib/gcp-analytics";
import type { GoogleCosts } from "@/lib/google-costs";
import type { UptimeReport } from "@/lib/gcp-monitoring";
import type { AnalyticsRow, WebAnalytics } from "@/lib/vercel-analytics";
import type { runtimeDeployment, VercelDeployment, VercelReport } from "@/lib/vercel-api";

const number = new Intl.NumberFormat("en-US");
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

function bytes(value: number) {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let size = value;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit += 1; }
  return `${size >= 10 || unit === 0 ? Math.round(size) : size.toFixed(1)} ${units[unit]}`;
}

function duration(ms: number | null) {
  if (ms === null) return "—";
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

function percent(value: number | null, digits = 1) {
  return value === null ? "—" : `${(value * 100).toFixed(digits)}%`;
}

function ago(time: number) {
  const minutes = Math.round((Date.now() - time) / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)}m ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
}

function shortDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** Daily stacked columns: the first series sits on the baseline, the second (errors) on top. */
function DailyBars({ days, series, label, format = number.format }: { days: { date: string; values: [number, number] }[]; series: [string, string?]; label: string; format?: (value: number) => string }) {
  const peak = Math.max(0, ...days.map((day) => day.values[0] + day.values[1]));
  const maximum = peak || 1;
  return (
    <figure className="platform-chart">
      <div className="platform-legend" aria-hidden="true"><span><i className="primary" /> {series[0]}</span>{series[1] ? <span><i className="error" /> {series[1]}</span> : null}</div>
      <div className="platform-bars" role="img" aria-label={label}>
        {days.map((day, index) => {
          const [first, second] = day.values;
          return (
            <div className="platform-bar-slot" key={day.date}>
              <span className="platform-tip">{shortDate(day.date)}<br />{series[0]}: {format(first)}{series[1] ? <><br />{series[1]}: {format(second)}</> : null}</span>
              <div className="platform-bar">
                {second ? <span className="error" style={{ height: `${(second / maximum) * 100}%` }} /> : null}
                {first ? <span className="primary" style={{ height: `${(first / maximum) * 100}%` }} /> : null}
                {!first && !second ? <span className="empty" /> : null}
              </div>
              {index === 0 || index === days.length - 1 || index === Math.floor(days.length / 2) ? <small>{shortDate(day.date)}</small> : null}
            </div>
          );
        })}
      </div>
      <figcaption className="platform-axis-note">Peak {format(peak)} a day</figcaption>
    </figure>
  );
}

function Setup({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="platform-setup"><strong>{title}</strong><p>{children}</p></div>;
}

function Breakdown({ title, rows, total }: { title: string; rows: AnalyticsRow[]; total: number }) {
  return (
    <div className="platform-breakdown">
      <h3>{title}</h3>
      {rows.length ? <ul>{rows.map((row) => (
        <li key={row.label}>
          <span className="platform-breakdown-fill" style={{ width: `${total ? (row.views / total) * 100 : 0}%` }} aria-hidden="true" />
          <span>{row.label}</span><strong>{number.format(row.views)}</strong>
        </li>
      ))}</ul> : <p className="admin-empty">Nothing yet.</p>}
    </div>
  );
}

function StatePill({ state }: { state: VercelDeployment["state"] }) {
  const tone = state === "READY" ? "operational" : state === "ERROR" ? "down" : state === "CANCELED" ? "not_configured" : "degraded";
  const label = { READY: "Ready", ERROR: "Failed", BUILDING: "Building", QUEUED: "Queued", INITIALIZING: "Starting", CANCELED: "Canceled" }[state];
  return <span className={`status-pill ${tone}`}>{label}</span>;
}

/** Google spend this month against the same days last month, by kind of call. */
export function GoogleCostCard({ costs }: { costs: GoogleCosts | null }) {
  const money = (value: number) => new Intl.NumberFormat("en-CA", { style: "currency", currency: costs?.ok ? costs.currency : "USD", currencyDisplay: "code" }).format(value);
  const change = (current: number, previous: number) => {
    const difference = Math.round((current - previous) * 100) / 100;
    return difference === 0 ? "No change" : `${difference > 0 ? "+" : "−"}${money(Math.abs(difference))}`;
  };
  const heading = <div className="admin-card-heading"><div><p className="eyebrow">Google Cloud{costs?.ok ? costs.source === "billed" ? " · Billed" : " · Estimate" : ""}</p><h2>Google cost</h2></div></div>;
  if (!costs) return <article className="admin-card platform-wide">{heading}<Setup title="Not connected">Costs appear once Google Cloud is connected.</Setup></article>;
  if (!costs.ok) return <article className="admin-card platform-wide">{heading}<Setup title="Cost data failed">{costs.error}</Setup></article>;
  const { current, previous, previousFullMonth } = costs;
  const lastMonth = new Date(`${costs.daily[0].date}T00:00:00Z`).toLocaleDateString("en", { month: "long", timeZone: "UTC" });
  return (
    <article className="admin-card platform-wide">
      {heading}
      <dl className="platform-costs">
        <div><dt>This month so far</dt><dd>{money(current.cost)}</dd></div>
        <div><dt>Same days in {lastMonth}</dt><dd>{money(previous.cost)}</dd></div>
        <div><dt>Difference</dt><dd className={current.cost - previous.cost >= 0.005 ? "platform-warn" : undefined}>{change(current.cost, previous.cost)}</dd></div>
        <div><dt>All of {lastMonth}</dt><dd>{money(previousFullMonth.cost)}</dd></div>
      </dl>
      <DailyBars days={costs.daily.map((day) => ({ date: day.date, values: [day.cost, 0] }))} format={money} label={`Daily Google cost since ${shortDate(costs.daily[0].date)}`} series={["Cost"]} />
      {costs.lines.length ? (
        <div className="admin-table-wrap"><table className="platform-table"><thead><tr><th>What for</th><th>Calls this month</th><th>Same days last month</th><th>Cost this month</th><th>Same days last month</th><th>Difference</th></tr></thead>
          <tbody>{costs.lines.map((line) => <tr key={line.name}><td><strong>{line.name}</strong></td><td>{number.format(line.current.calls)}</td><td>{number.format(line.previous.calls)}</td><td>{money(line.current.cost)}</td><td>{money(line.previous.cost)}</td><td className={line.current.cost - line.previous.cost >= 0.005 ? "platform-warn" : undefined}>{change(line.current.cost, line.previous.cost)}</td></tr>)}</tbody></table></div>
      ) : <p className="admin-empty">No Google calls since {shortDate(costs.daily[0].date)}.</p>}
      <p className="platform-footnote">{costs.source === "billed"
        ? "From the Cloud Billing export, after credits and before tax. Google can take a day or more to add recent use."
        : "Estimated from call counts and Google’s list prices, before tax. Opening hours are worked out from place lookups minus photos, so they can be a little high."} Google’s free allowance starts again on the 1st, so costs usually show up later in the month.</p>
      {costs.billingError ? <Setup title="Billing export unavailable, showing an estimate">{costs.billingError}</Setup> : null}
    </article>
  );
}

export function PlatformDashboard({ gcp, costs, uptime, vercel, analytics, runtime, database }: {
  gcp: GcpAnalytics | null;
  costs: GoogleCosts | null;
  analytics: WebAnalytics | null;
  uptime: UptimeReport | null;
  vercel: VercelReport | null;
  runtime: ReturnType<typeof runtimeDeployment>;
  database: DatabaseStats | null;
}) {
  const googleOk = gcp?.ok ? gcp : null;
  const vercelOk = vercel?.ok ? vercel : null;
  const primaryCheck = uptime?.ok ? uptime.checks.find((check) => check.name.includes("app")) ?? uptime.checks[0] : undefined;
  const googleRequests = googleOk ? googleOk.services.reduce((sum, service) => sum + service.requests, 0) : null;
  const googleToday = googleOk ? googleOk.services.reduce((sum, service) => sum + service.today, 0) : null;

  const analyticsOk = analytics?.ok ? analytics : null;
  const tiles = [
    { icon: Eye, label: "Page views, 30 days", value: analyticsOk ? compact.format(analyticsOk.views) : "—", note: analyticsOk ? `${analyticsOk.visitors === null ? "—" : number.format(analyticsOk.visitors)} visitors · production only` : "Connect Vercel Web Analytics" },
    { icon: Activity, label: "Uptime, 30 days", value: primaryCheck ? formatUptime(primaryCheck.uptime.month) : "—", note: primaryCheck ? `24h ${formatUptime(primaryCheck.uptime.day)} · ${primaryCheck.current === "up" ? "up now" : primaryCheck.current === "down" ? "down now" : "no recent data"}` : "No uptime checks yet" },
    { icon: Cloud, label: "Google API calls, 30 days", value: googleRequests === null ? "—" : compact.format(googleRequests), note: googleToday === null ? "Connect Google Cloud" : `${number.format(googleToday)} in the last 24h` },
    { icon: Rocket, label: "Deploys, 30 days", value: vercelOk ? number.format(vercelOk.summary.total) : "—", note: vercelOk ? `${percent(vercelOk.summary.successRate, 0)} succeeded · median build ${duration(vercelOk.summary.medianBuildMs)}` : "Connect Vercel" },
    { icon: Database, label: "Database size", value: database ? bytes(database.sizeBytes) : "—", note: database ? `${database.tables.length} largest tables below` : "No database" },
  ];

  return <>
    <header className="admin-heading admin-list-heading">
      <div><p className="eyebrow">Platform</p><h1>Under the hood.</h1><p>Visitors, traffic, quotas, deploys and storage across Vercel, Google Cloud and Supabase. Refreshes every minute.</p></div>
    </header>

    <section className="admin-metrics platform-metrics" aria-label="Platform summary">
      {tiles.map(({ icon: Icon, label, value, note }) => <article className="admin-metric" key={label}><Icon size={18} /><p>{label}</p><strong>{value}</strong><small>{note}</small></article>)}
    </section>

    <section className="platform-grid">
      <article className="admin-card platform-wide">
        <div className="admin-card-heading"><div><p className="eyebrow">Vercel · Web Analytics</p><h2>Who&rsquo;s visiting</h2></div></div>
        {!analytics ? <Setup title="Not connected">Set VERCEL_API_TOKEN. See docs/gcp-integration.md → Platform analytics.</Setup>
          : !analytics.ok ? <Setup title="Web Analytics unavailable">{analytics.error === "Forbidden" ? "The Vercel token can’t read Observability data. Create a token with access to this team and set it as VERCEL_API_TOKEN." : analytics.error}</Setup>
          : <>
            <DailyBars days={analytics.daily.map((day) => ({ date: day.date, values: [day.views, 0] }))} label={`Daily production page views over ${analytics.daily.length} days`} series={["Page views"]} />
            <div className="platform-breakdowns">
              <Breakdown rows={analytics.pages} title="Top pages" total={analytics.views} />
              <Breakdown rows={analytics.referrers} title="Referrers" total={analytics.views} />
              <Breakdown rows={analytics.countries} title="Countries" total={analytics.views} />
              <Breakdown rows={analytics.devices} title="Devices" total={analytics.views} />
            </div>
          </>}
      </article>

      <GoogleCostCard costs={costs} />

      <article className="admin-card platform-wide">
        <div className="admin-card-heading"><div><p className="eyebrow">Google Cloud · {gcp?.projectId ?? "not connected"}</p><h2>Google API traffic</h2></div></div>
        {!gcp ? <Setup title="Not connected">Set GCP_PROJECT_ID and GCP_SERVICE_ACCOUNT_KEY. See docs/gcp-integration.md.</Setup>
          : !gcp.ok ? <Setup title="Cloud Monitoring failed">{gcp.error}</Setup>
          : <>
            <DailyBars days={gcp.daily.map((day) => ({ date: day.date, values: [day.ok, day.errors] }))} label={`Daily Google API requests over ${gcp.daily.length} days`} series={["Successful", "Errors (4xx/5xx)"]} />
            {gcp.services.length ? (
              <div className="admin-table-wrap"><table className="platform-table"><thead><tr><th>Service</th><th>30 days</th><th>Last 24h</th><th>Error rate</th><th>p95 latency</th></tr></thead>
                <tbody>{gcp.services.map((service) => <tr key={service.service}><td><strong>{service.name}</strong><span>{service.service}</span></td><td>{number.format(service.requests)}</td><td>{number.format(service.today)}</td><td className={service.errorRate && service.errorRate > 0.02 ? "platform-warn" : undefined}>{percent(service.errorRate)}</td><td>{service.p95Ms === null ? "—" : `${Math.round(service.p95Ms)} ms`}</td></tr>)}</tbody></table></div>
            ) : <p className="admin-empty">No Google API calls in this project yet. Traffic appears once production uses the tripboard-ops Maps key.</p>}
          </>}
      </article>

      <article className="admin-card">
        <div className="admin-card-heading"><div><p className="eyebrow">Google Cloud</p><h2>Daily quotas today</h2></div></div>
        {googleOk ? <>
          <ul className="platform-quotas">{googleOk.quotas.map((quota) => {
            const share = quota.limit ? Math.min(1, quota.used / quota.limit) : 0;
            return <li key={`${quota.service}/${quota.metric}`}>
              <div><strong>{quota.name}</strong><span className={quota.uncapped ? "platform-warn" : undefined}>{number.format(quota.used)}{quota.limit ? ` of ${number.format(quota.limit)}` : quota.uncapped ? " · no daily cap" : ""}</span></div>
              <div className="platform-meter" role="meter" aria-label={`${quota.name} quota`} aria-valuemin={0} aria-valuemax={quota.limit ?? 0} aria-valuenow={quota.used}><span className={share >= 0.8 ? "error" : "primary"} style={{ width: `${Math.max(share ? 2 : 0, share * 100)}%` }} /></div>
            </li>;
          })}</ul>
          <p className="platform-footnote">Daily caps reset {new Date(googleOk.quotaResetsAt).toLocaleTimeString("en", { hour: "numeric", minute: "2-digit", timeZoneName: "short" })}. Turns red at 80%.{googleOk.quotas.some((quota) => quota.uncapped) ? " Set a cap for anything marked “no daily cap” in APIs & Services → Quotas." : ""}</p>
        </> : <Setup title="Not connected">Quota use appears once Google Cloud is connected.</Setup>}
      </article>

      <article className="admin-card">
        <div className="admin-card-heading"><div><p className="eyebrow">Google Cloud</p><h2>Uptime checks</h2></div></div>
        {uptime?.ok && uptime.checks.length ? <ul className="admin-plain-list">{uptime.checks.map((check) => <li key={check.id}><strong>{check.name}</strong><span>{formatUptime(check.uptime.month)} over 30 days · 7d {formatUptime(check.uptime.week)} · every {Math.round(check.periodSeconds / 60)} min</span></li>)}</ul>
          : <Setup title={uptime && !uptime.ok ? "Cloud Monitoring failed" : "No uptime checks yet"}>{uptime && !uptime.ok ? uptime.error : "Create them with the commands in docs/gcp-integration.md once /api/health is live."}</Setup>}
      </article>

      <article className="admin-card platform-wide">
        <div className="admin-card-heading"><div><p className="eyebrow">Vercel{vercelOk ? ` · ${vercelOk.project.name}` : ""}</p><h2>Deployments</h2></div></div>
        {!vercel ? <Setup title="Not connected">Set VERCEL_API_TOKEN. The project and team are read from Vercel&rsquo;s OIDC token. See docs/gcp-integration.md → Platform analytics.</Setup>
          : !vercel.ok ? <Setup title="Vercel API failed">{vercel.error}</Setup>
          : <>
            <DailyBars days={vercel.summary.daily.map((day) => ({ date: day.date, values: [day.ready, day.failed] }))} label={`Daily deployments over ${vercel.summary.daily.length} days`} series={["Ready", "Failed"]} />
            <div className="admin-table-wrap"><table className="platform-table"><thead><tr><th>Deployment</th><th>State</th><th>Build</th><th>When</th></tr></thead>
              <tbody>{vercel.deployments.slice(0, 12).map((deployment) => <tr key={deployment.id}>
                <td><a href={`https://${deployment.url}`} rel="noreferrer" target="_blank"><strong>{deployment.message ?? deployment.url}</strong></a><span>{deployment.production ? "Production" : "Preview"}{deployment.branch ? ` · ${deployment.branch}` : ""}{deployment.commit ? ` · ${deployment.commit}` : ""}{deployment.creator ? ` · ${deployment.creator}` : ""}</span></td>
                <td><StatePill state={deployment.state} /></td><td>{duration(deployment.buildMs)}</td><td>{ago(deployment.createdAt)}</td>
              </tr>)}</tbody></table></div>
          </>}
      </article>

      <article className="admin-card">
        <div className="admin-card-heading"><div><p className="eyebrow">Vercel</p><h2>This server</h2></div></div>
        <dl className="admin-detail-list">
          <div><dt>Environment</dt><dd>{runtime.environment}</dd></div>
          <div><dt>Region</dt><dd>{runtime.region ?? "local"}</dd></div>
          <div><dt>Commit</dt><dd>{runtime.commit ? `${runtime.commit}${runtime.branch ? ` on ${runtime.branch}` : ""}` : "—"}</dd></div>
          {vercelOk ? <>
            <div><dt>Live production</dt><dd>{vercelOk.production?.commit ?? "—"} · {vercelOk.production ? ago(vercelOk.production.createdAt) : "—"}</dd></div>
            <div><dt>Root directory</dt><dd>{vercelOk.project.rootDirectory || "repo root"}</dd></div>
            <div><dt>Node.js</dt><dd>{vercelOk.project.nodeVersion ?? "—"}</dd></div>
            <div><dt>Domains</dt><dd>{vercelOk.domains.map((domain) => `${domain.name}${domain.verified ? "" : " (unverified)"}`).join(", ") || "—"}</dd></div>
          </> : null}
        </dl>
      </article>

      <article className="admin-card">
        <div className="admin-card-heading"><div><p className="eyebrow">Supabase</p><h2>Largest tables</h2></div></div>
        {database ? <div className="admin-table-wrap"><table className="platform-table"><thead><tr><th>Table</th><th>Rows</th><th>Size</th></tr></thead>
          <tbody>{database.tables.map((table) => <tr key={table.name}><td><strong>{table.name}</strong></td><td>{number.format(table.rows)}</td><td>{bytes(table.sizeBytes)}</td></tr>)}</tbody></table></div>
          : <Setup title="No database">DATABASE_URL isn&rsquo;t set.</Setup>}
      </article>
    </section>
  </>;
}
