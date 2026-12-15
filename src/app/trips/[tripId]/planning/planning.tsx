"use client";
import { useState, type FormEvent } from "react";
import { ArrowLeft, GitBranch, Plus, Plane, TrainFront, BedDouble, MapPin, Lightbulb } from "lucide-react";
import {
  kinds,
  appendPaths,
  highlights,
  pathTo,
  summary,
  subtree,
  duplicate,
  treeSchema,
  type Board,
  type PlanNode,
} from "@/lib/planning/plan";
import { PlanningChat, type ChatAccount } from "./chat";
import { Connection } from "./connection";
import { Research } from "./research";
import type { OwnKeyProvider } from "@/lib/assistant/providers";

import { savePlan, promote } from "./actions";

type TripInfo = { id: string; title: string; start: string; end: string; destination: string };
const icons = { Flight: Plane, Transit: TrainFront, Hotel: BedDouble, Place: MapPin, Idea: Lightbulb };
function timing(n: PlanNode) {
  return [[n.start, n.time].filter(Boolean).join(" "), [n.end, n.arrival].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(" → ");
}
function Stats({ path, trip }: { path: PlanNode[]; trip: TripInfo }) {
  const s = summary(path, trip.start, trip.end);
  return (
    <div className="p-stats">
      <strong>{s.cost || "No prices yet"}</strong>
      {s.unknown > 0 && <span>{s.unknown} unpriced</span>}
      <p>
        {s.days ? s.days + " days spanned" : "Dates open"}
        {s.remaining !== null &&
          s.days > 0 &&
          " · " +
            (s.remaining >= 0 ? s.remaining + " days outside this span" : -s.remaining + " days over trip length")}
      </p>
      <p>
        {Math.floor(s.minutes / 60)}h {s.minutes % 60}m travel
        {s.missingTime > 0 && " · " + s.missingTime + " durations missing"}
      </p>
      {s.warnings.map((w, i) => (
        <p className="p-warning" key={i}>
          {w}
        </p>
      ))}
    </div>
  );
}
export function Planning({
  trip,
  initial,
  demo,
  providers,
  web,
  account,
  chatResult,
}: {
  account?: ChatAccount;
  chatResult?: string;
  providers: OwnKeyProvider[];
  web: boolean;
  trip: TripInfo;
  initial: Board;
  demo: boolean;
}) {
  const [board, setBoard] = useState(initial),
    [selected, select] = useState<string | null>(null);
  const [form, edit] = useState<{ parent: string | null; node?: PlanNode } | null>(null);
  const [busy, setBusy] = useState(false),
    [notice, say] = useState("");
  const [compare, setCompare] = useState(false);
  const { nodes, revision, applied } = board;
  const path = pathTo(nodes, selected),
    current = path.at(-1);
  const leaves = nodes.filter((n) => !nodes.some((c) => c.parent === n.id));
  const badges = compare
    ? highlights(
        leaves.map((n) => pathTo(nodes, n.id)),
        trip.start,
        trip.end,
      )
    : [];
  function focus(id: string | null) {
    select(id);
    edit(null);
    setCompare(false);
    say("");
  }
  async function persist(next: PlanNode[], id: string | null, apply = false) {
    const parsed = treeSchema.safeParse(next);
    if (!parsed.success) {
      say(parsed.error.issues[0].message);
      return false;
    }
    setBusy(true);
    try {
      const saved =
        apply && id
          ? await promote(trip.id, revision, id)
          : demo
            ? { ...board, nodes: parsed.data }
            : await savePlan(trip.id, revision, parsed.data);
      if (!saved) {
        say("This board changed or access expired. Reload before trying again.");
        return false;
      }
      if (saved === "full") {
        say("Make room in the shared agenda first.");
        return false;
      }
      setBoard(saved);
      focus(id);
      say(apply ? "Added to the agenda and matching trip days." : demo ? "Saved for this visit." : "Saved");
      return true;
    } catch {
      say("Couldn’t save. Check your connection and try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form) return;
    const fields = Object.fromEntries([...new FormData(e.currentTarget)].filter(([, v]) => v !== ""));
    const id = form.node?.id ?? crypto.randomUUID();
    const result = treeSchema.element.safeParse({
      ...fields,
      id,
      parent: form.parent,
      amount: fields.amount ? Number(fields.amount) : undefined,
      minutes: fields.minutes ? Number(fields.minutes) : undefined,
      currency: String(fields.currency || "CAD").toUpperCase(),
    });
    if (!result.success) {
      say(result.error.issues[0].message);
      return;
    }
    void persist(form.node ? nodes.map((n) => (n.id === id ? result.data : n)) : [...nodes, result.data], id);
  }
  function tree(parent: string | null) {
    return (
      <ul>
        {nodes
          .filter((n) => n.parent === parent)
          .map((n) => {
            const Icon = icons[n.kind];
            return (
              <li key={n.id}>
                <button
                  aria-pressed={selected === n.id}
                  className={path.includes(n) ? "p-route" : ""}
                  onClick={() => focus(n.id)}
                >
                  <Icon size={17} />
                  <span>
                    <b>{n.title}</b>
                    <small>
                      {timing(n) || n.location || n.kind}
                      {applied.includes(n.id) && " · Added"}
                    </small>
                  </span>
                  <strong>{n.amount !== undefined ? n.currency + " " + n.amount : "—"}</strong>
                </button>
                {nodes.some((c) => c.parent === n.id) && tree(n.id)}
              </li>
            );
          })}
      </ul>
    );
  }
  async function savePaths(paths: import("@/lib/planning/plan").Option[][]) {
    try {
      const next = appendPaths(nodes, selected, paths);
      return await persist(next, next.at(-1)!.id);
    } catch {
      say("Check suggested dates and the 150-option limit.");
      return false;
    }
  }
  function add(parent: string | null) {
    focus(parent);
    edit({ parent });
  }
  return (
    <main className="planning">
      <header>
        <a href={"/trips/" + trip.id}>
          <ArrowLeft size={16} /> Itinerary
        </a>
        <span>{trip.title}</span>
        {demo && <small>Demo · changes last until reload</small>}
      </header>
      <div className="p-bar">
        <h1>Planning</h1>
        {!demo && (
          <PlanningChat
            trip={trip.id}
            account={account}
            result={chatResult}
            providers={providers}
            current={current}
            save={savePaths}
            busy={busy}
          />
        )}
        <button
          onClick={() => {
            edit(null);
            setCompare(!compare);
          }}
          disabled={!nodes.length}
        >
          {compare ? "Board" : "Compare paths (" + leaves.length + ")"}
        </button>
        <button className="p-primary" onClick={() => add(null)}>
          <Plus size={16} /> New path
        </button>
      </div>
      {selected && <button onClick={() => focus(null)}>Clear selection</button>}
      <Research
        key={selected || "root"}
        trip={trip}
        path={path}
        providers={providers}
        web={web}
        demo={demo}
        busy={busy}
        save={savePaths}
      />
      <div role="status">{notice}</div>
      {compare ? (
        <div className="p-compare">
          {leaves.map((leaf, i) => {
            const route = pathTo(nodes, leaf.id);
            return (
              <article key={leaf.id}>
                <h2>Path {i + 1}</h2>
                {badges[i] && <strong className="p-warning">{badges[i]}</strong>}
                <Stats path={route} trip={trip} />
                {route.map((n) => (
                  <p key={n.id}>
                    <b>{n.title}</b>
                    <small>{timing(n)}</small>
                  </p>
                ))}
                <button onClick={() => focus(leaf.id)}>Review path</button>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="p-columns">
          <section className="p-tree">
            <h2>
              <GitBranch size={18} /> {trip.destination || "Start"}
            </h2>
            {nodes.length ? (
              tree(null)
            ) : (
              <>
                <p>
                  Start with a flight, a city or a hotel. Add the next stop or branch off to try another route.
                </p>
                <button onClick={() => add(null)}>Add first option</button>
              </>
            )}
          </section>
          <aside>
            {form ? (
              <form key={form.node?.id || form.parent || "root"} onSubmit={submit}>
                <h2>{form.node ? "Edit option" : current ? "After " + current.title : "New path"}</h2>
                <label>
                  Type
                  <select name="kind" defaultValue={form.node?.kind || "Flight"}>
                    {kinds.map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Title
                  <input
                    name="title"
                    required
                    maxLength={120}
                    defaultValue={form.node?.title}
                    placeholder="Toronto → London"
                  />
                </label>
                <label>
                  Location
                  <input name="location" maxLength={120} defaultValue={form.node?.location} />
                </label>
                <div className="p-pair">
                  {(["start", "end", "time", "arrival", "amount", "currency", "minutes", "checked"] as const).map(
                    (key, i) => (
                      <label key={key}>
                        {
                          [
                            "Start date",
                            "End date",
                            "Departure / start",
                            "Arrival / end",
                            "Total price",
                            "Currency",
                            "Travel minutes",
                            "Price checked",
                          ][i]
                        }
                        <input
                          name={key}
                          type={["date", "date", "time", "time", "number", "text", "number", "date"][i]}
                          step={key === "amount" ? "0.01" : undefined}
                          min={key === "amount" ? 0 : key === "minutes" ? 1 : undefined}
                          maxLength={key === "currency" ? 3 : undefined}
                          defaultValue={form.node?.[key] ?? (key === "currency" ? "CAD" : "")}
                        />
                      </label>
                    ),
                  )}
                </div>
                <label>
                  Source link
                  <input type="url" name="source" defaultValue={form.node?.source} />
                </label>
                <label>
                  Notes
                  <textarea name="note" maxLength={1000} defaultValue={form.node?.note} />
                </label>
                <div>
                  <button className="p-primary" disabled={busy}>
                    Save option
                  </button>{" "}
                  <button type="button" onClick={() => edit(null)}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : current ? (
              <>
                <h2>{current.title}</h2>
                <p>{[current.kind, current.location, timing(current)].filter(Boolean).join(" · ")}</p>
                <p>{current.note}</p>
                {current.source && (
                  <a href={current.source} target="_blank" rel="noreferrer">
                    View source ↗
                  </a>
                )}
                {current.checked && <small>Checked {current.checked}</small>}
                <div className="p-actions">
                  <button className="p-primary" onClick={() => add(current.id)}>
                    Add next stop
                  </button>
                  <button onClick={() => add(current.parent)}>Add alternative</button>
                  <button onClick={() => edit({ node: current, parent: current.parent })}>Edit</button>
                  <button
                    disabled={busy}
                    onClick={() => {
                      const copies = duplicate(nodes, current.id);
                      void persist([...nodes, ...copies], copies[0].id);
                    }}
                  >
                    Copy branch
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => {
                      const cut = subtree(nodes, current.id);
                      if (
                        confirm(
                          "Remove " +
                            cut.length +
                            " options including this branch? Existing agenda entries will stay.",
                        )
                      )
                        void persist(
                          nodes.filter((n) => !cut.includes(n)),
                          current.parent,
                        );
                    }}
                  >
                    Remove
                  </button>
                </div>
                <h2>Selected path</h2>
                <p>{path.map((n) => n.title).join(" → ")}</p>
                <Stats path={path} trip={trip} />
                <button
                  disabled={busy || demo || path.every((n) => applied.includes(n.id))}
                  onClick={() => {
                    if (
                      confirm(
                        "Append new options to the shared agenda and add day notes for dates within the trip? Existing bookings and prices in Money won’t change.",
                      )
                    )
                      void persist(nodes, current.id, true);
                  }}
                >
                  Add path to itinerary
                </button>
                {applied.some((id) => path.some((n) => n.id === id)) && (
                  <small>Already added stops are skipped. Edits here won’t change your itinerary.</small>
                )}
              </>
            ) : (
              <>
                <h2>Path details</h2>
                <p>Select an option to see the journey up to that point, check connections or create a branch.</p>
              </>
            )}
          </aside>
        </div>
      )}
      {!demo && (
        <div style={{ marginTop: 20 }}>
          <Connection id={trip.id} />
        </div>
      )}
    </main>
  );
}
