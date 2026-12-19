"use client";
import { useState, type FormEvent } from "react";
import { Sparkles } from "lucide-react";
import { instructions, parsePaths, type Option } from "@/lib/planning/plan";
import { PROVIDER_INFO, type OwnKeyProvider } from "@/lib/assistant/providers";
import { lookup } from "./lookup";

export function Research({
  trip,
  path,
  providers,
  web,
  demo,
  save,
  busy,
}: {
  trip: { id: string; destination: string; start: string; end: string };
  path: Option[];
  providers: OwnKeyProvider[];
  web: boolean;
  demo: boolean;
  save: (paths: Option[][]) => Promise<boolean>;
  busy: boolean;
}) {
  const [mode, setMode] = useState(demo ? "import" : "routes"),
    [paths, show] = useState<Option[][]>([]),
    [message, say] = useState(""),
    [pending, wait] = useState(false);
  const [fallback, setFallback] = useState<{ from: string; to: string; date: string } | null>(null);
  const [question, ask] = useState("");
  const context = JSON.stringify({
    destination: trip.destination,
    start: trip.start,
    end: trip.end,
    after: path.map((n) => [n.title, n.start, n.end, n.amount, n.currency]),
    today: new Date().toISOString().slice(0, 10),
  });
  const prompt =
    "Research alternatives for this trip. Continue after the selected stops. " + context + "\n" + question;
  async function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    setFallback(null);
    wait(true);
    say("");
    show([]);
    try {
      const result =
        mode === "import"
          ? { paths: parsePaths(String(fields.json)) }
          : await lookup(trip.id, mode, { ...fields, prompt });
      if ("error" in result) {
        say(result.error);
        if (mode === "routes")
          setFallback({ from: String(fields.from), to: String(fields.to), date: String(fields.date) });
      } else if (!result.paths.length) say("No matches. Try another date or location.");
      else show(result.paths);
    } catch {
      say(
        mode === "import"
          ? "Check the JSON, dates and sources. Each price needs a source and date checked."
          : "Search failed. Please try again.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <details>
      <summary>
        <Sparkles size={15} style={{ display: "inline" }} /> Research options{" "}
        {path.length ? "after " + path.at(-1)?.title : "from the start"}
      </summary>
      <form onSubmit={search}>
        <label>
          Search with
          <select
            disabled={pending}
            value={mode}
            onChange={(e) => {
              setFallback(null);
              setMode(e.target.value);
              show([]);
              say("");
            }}
          >
            {!demo && (
              <>
                <option value="routes">Fernbus or Google transit</option>
                <option value="venues">Hotels and places</option>
                <option value="agents">AI research team</option>
              </>
            )}
            <option value="import">My AI subscription · copy and paste</option>
          </select>
        </label>
        {mode === "routes" ? (
          <>
            <label>
              Network
              <select name="region">
                <option value="eu">Fernbus · Europe</option>
                <option value="us">Fernbus · North America</option>
                <option value="local">Google Maps · local transit</option>
              </select>
            </label>
            <div className="p-pair">
              <label>
                From
                <input name="from" required maxLength={100} />
              </label>
              <label>
                To
                <input name="to" required maxLength={100} />
              </label>
              <label>
                Date
                <input name="date" type="date" required defaultValue={path.at(-1)?.end || trip.start} />
              </label>
              <label>
                Leave after
                <input name="time" type="time" />
              </label>
            </div>
            <small>
              Fernbus uses FlixBus and FlixTrain in Europe and Greyhound in North America (ODbL). No live fares. Google Maps uses 09:00 if the time is
              blank.
            </small>
          </>
        ) : mode === "venues" ? (
          <div className="p-pair">
            <label>
              Looking for
              <input name="query" required defaultValue="Hotels" />
            </label>
            <label>
              Near
              <input name="near" required defaultValue={trip.destination} />
            </label>
          </div>
        ) : (
          <>
            <label>
              What would you like to compare?
              <textarea
                required={mode === "agents"}
                value={question}
                onChange={(e) => ask(e.target.value)}
                maxLength={1800}
                placeholder="Find three ways to get from London to Rome in five days under €400."
              />
            </label>
            {mode === "agents" ? (
              <>
                <label>
                  Model
                  <select name="provider">
                    <option value="free">Free models</option>
                    {providers.map((p) => (
                      <option key={p} value={p}>
                        {PROVIDER_INFO[p].name} · {PROVIDER_INFO[p].models[0].label}
                      </option>
                    ))}
                  </select>
                </label>
                <small>
                  Transport and destination agents research in parallel. A planner ranks the paths. This sends trip
                  dates, selected stops and your request to the provider and may use several billable calls.{" "}
                  {web ? "Web search enabled." : "Web search is off. Check prices with your provider."}
                </small>
              </>
            ) : (
              <>
                <label>
                  Copy this request into your AI chat
                  <textarea readOnly onFocus={(e) => e.target.select()} value={prompt + "\n" + instructions} />
                </label>
                <label>
                  Paste the JSON response
                  <textarea name="json" required maxLength={100000} />
                </label>
              </>
            )}
          </>
        )}
        <button disabled={pending || busy}>
          {pending ? "Researching…" : mode === "import" ? "Preview paths" : "Find options"}
        </button>
      </form>
      <p role="status">{message}</p>
      {fallback && (
        <div className="p-actions">
          <a
            target="_blank"
            rel="noreferrer"
            href={
              "https://www.google.com/maps/dir/?" +
              new URLSearchParams({
                api: "1",
                origin: fallback.from,
                destination: fallback.to,
                travelmode: "transit",
              })
            }
          >
            Check Google Maps ↗
          </a>
          <a
            target="_blank"
            rel="noreferrer"
            href={
              "https://www.google.com/travel/flights?" +
              new URLSearchParams({
                q: "Flights from " + fallback.from + " to " + fallback.to + " on " + fallback.date,
              })
            }
          >
            Check flights ↗
          </a>
          <small>Confirm the date in the search results.</small>
        </div>
      )}
      {paths.length > 0 && (
        <>
          <p>Review dates and prices before saving. All options remain drafts.</p>
          {paths.map((route, i) => (
            <article key={i}>
              {route.map((n, j) => (
                <p key={j}>
                  <b>{n.title}</b> ·{" "}
                  {[
                    n.start,
                    n.time,
                    n.end,
                    n.arrival,
                    n.location,
                    n.minutes && n.minutes + " min",
                    n.amount !== undefined && n.currency + " " + n.amount,
                    n.note,
                  ]
                    .filter(Boolean)
                    .join(" · ")}{" "}
                  {n.source && (
                    <a target="_blank" rel="noreferrer" href={n.source}>
                      Source ↗
                    </a>
                  )}{" "}
                  {n.checked}
                </p>
              ))}
              <button
                disabled={busy}
                onClick={async () => {
                  if (await save([route])) show([]);
                }}
              >
                Save this path
              </button>
            </article>
          ))}
          {paths.length > 1 && (
            <button
              disabled={busy}
              onClick={async () => {
                if (await save(paths)) show([]);
              }}
            >
              Save all as alternatives
            </button>
          )}
        </>
      )}
    </details>
  );
}
