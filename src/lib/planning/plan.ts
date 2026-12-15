import { z } from "zod";

export const kinds = ["Flight", "Transit", "Hotel", "Place", "Idea"] as const;
export const optionSchema = z.object({
  title: z.string().trim().min(1).max(120),
  kind: z.enum(kinds),
  location: z.string().trim().max(120).optional(),
  start: z.iso.date().optional(),
  end: z.iso.date().optional(),
  time: z.iso.time({ precision: -1 }).optional(),
  arrival: z.iso.time({ precision: -1 }).optional(),
  minutes: z.number().int().positive().max(100000).optional(),
  amount: z.number().min(0).max(10000000).optional(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .default("CAD"),
  note: z.string().max(1000).optional(),
  source: z
    .url({ protocol: /^https?$/ })
    .max(1000)
    .optional(),
  checked: z.iso.date().optional(),
});
export type Option = z.infer<typeof optionSchema>;
const nodeSchema = optionSchema.extend({ id: z.uuid(), parent: z.uuid().nullable() });
export type PlanNode = z.infer<typeof nodeSchema>;
export type Board = { nodes: PlanNode[]; revision: number; applied: string[] };
export const empty: Board = { nodes: [], revision: 0, applied: [] };

// Parents precede children, so cycles, orphans and duplicate ids are invalid.
export const treeSchema = z
  .array(nodeSchema)
  .max(150)
  .refine((nodes) => {
    const seen = new Set<string>();
    for (const n of nodes) {
      if (
        seen.has(n.id) ||
        (n.parent && !seen.has(n.parent)) ||
        (n.end && (!n.start || n.end < n.start)) ||
        (n.time && !n.start) ||
        (n.arrival && !n.end)
      )
        return false;
      seen.add(n.id);
    }
    return true;
  }, "Check the branch connections and dates. Include a date for each time.");
export function pathTo(nodes: PlanNode[], id: string | null) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const result: PlanNode[] = [];
  while (id) {
    const n = byId.get(id);
    if (!n) break;
    result.unshift(n);
    id = n.parent;
  }
  return result;
}
export function subtree(nodes: PlanNode[], id: string) {
  const ids = new Set([id]);
  for (const n of nodes) if (n.parent && ids.has(n.parent)) ids.add(n.id);
  return nodes.filter((n) => ids.has(n.id));
}
export function duplicate(nodes: PlanNode[], id: string) {
  const copies = new Map<string, string>();
  return subtree(nodes, id).map((n) => {
    const next = crypto.randomUUID();
    copies.set(n.id, next);
    return {
      ...n,
      id: next,
      parent: n.parent ? (copies.get(n.parent) ?? n.parent) : null,
      title: n.id === id ? n.title.slice(0, 113) + " (copy)" : n.title,
    };
  });
}
export function appendPaths(nodes: PlanNode[], parent: string | null, paths: Option[][]) {
  const next = [...nodes];
  for (const path of paths) {
    let prev = parent;
    for (const step of path) {
      const node: PlanNode = { ...step, id: crypto.randomUUID(), parent: prev };
      next.push(node);
      prev = node.id;
    }
  }
  return treeSchema.parse(next);
}
export function summary(path: PlanNode[], first = "", last = "") {
  const totals = new Map<string, number>(),
    warnings: string[] = [],
    dates: string[] = [];
  let minutes = 0,
    unknown = 0,
    missingTime = 0,
    free = "",
    previous = "";
  const busy = new Map<string, string>();
  for (const n of path) {
    if (n.amount === undefined) unknown++;
    else totals.set(n.currency, (totals.get(n.currency) ?? 0) + Math.round(n.amount * 100));
    if (n.start) {
      dates.push(n.start, n.end || n.start);
      if ((first && n.start < first) || (last && (n.end || n.start) > last))
        warnings.push(n.title + " falls outside trip dates");
      if (n.start < previous) warnings.push(n.title + " starts out of order");
      previous = n.start;
      if (n.kind !== "Hotel" && free && n.start < free.slice(0, 10) && !n.time)
        warnings.push(n.title + " starts before the previous arrival");
      if (n.kind !== "Hotel" && n.time) {
        const start = n.start + "T" + n.time;
        if (start < free) warnings.push(n.title + " overlaps an earlier stop");
        const end = n.end && n.arrival ? n.end + "T" + n.arrival : start;
        if (end < start) warnings.push(n.title + " arrives before departure in local time");
        if (end > free) free = end;
      } else if ((n.kind === "Flight" || n.kind === "Transit") && n.end && n.arrival) {
        const end = n.end + "T" + n.arrival;
        if (end > free) free = end;
      }
      if (n.kind === "Hotel" && n.end) {
        for (const [a, b] of busy)
          if (n.start < b && n.end > a) {
            warnings.push(n.title + " overlaps another stay");
            break;
          }
        busy.set(n.start, n.end);
      }
    }
    if (n.kind === "Flight" || n.kind === "Transit") {
      if (n.minutes) minutes += n.minutes;
      else missingTime++;
    }
  }
  dates.sort();
  const days = dates.length ? (Date.parse(dates.at(-1)!) - Date.parse(dates[0])) / 86400000 + 1 : 0;
  const window = first && last ? (Date.parse(last) - Date.parse(first)) / 86400000 + 1 : 0;
  return {
    totals,
    cost: [...totals].map(([code, cents]) => code + " " + (cents / 100).toFixed(2)).join(" + "),
    unknown,
    minutes,
    missingTime,
    days,
    remaining: window ? window - days : null,
    warnings,
  };
}

export const proposals = z.array(z.array(optionSchema).min(1).max(12)).min(1).max(6);
export const instructions =
  "Return only a JSON array of alternative paths. Each path is an array of stops in order. Each stop needs title, kind (Flight, Transit, Hotel, Place or Idea), currency (ISO uppercase). Optional fields: location, start and end (YYYY-MM-DD), time and arrival (HH:mm with matching dates), minutes (elapsed travel), amount (total, never nightly), source (http URL), checked (YYYY-MM-DD), note. Omit unknown fields. Include a source and date checked for each price. Never invent fares, schedules or sources. Up to 6 paths of 12 stops.";
export function decodePaths(text: string) {
  const paths = proposals.parse(
    JSON.parse(
      text
        .trim()
        .replace(/^\x60{3}(?:json)?/i, "")
        .replace(/\x60{3}$/, ""),
    ),
  );
  return paths;
}
export function parsePaths(text: string) {
  const paths = decodePaths(text);
  if (paths.flat().some((n) => n.amount !== undefined && (!n.source || !n.checked)))
    throw Error("Missing price source");
  appendPaths([], null, paths);
  return paths;
}

// Only compare complete, conflict-free paths in the same currency.
export function highlights(paths: PlanNode[][], first: string, last: string) {
  const stats = paths.map((path) => summary(path, first, last));
  const eligible = stats.filter((s) => !s.warnings.length);
  const priced = eligible.filter((s) => !s.unknown && s.totals.size === 1);
  const currencies = new Set(priced.flatMap((s) => [...s.totals.keys()]));
  const timed = eligible.filter((s) => !s.missingTime && s.minutes > 0);
  const cents = (s: ReturnType<typeof summary>) => [...s.totals.values()][0];
  return stats.map((s) =>
    [
      priced.length > 1 &&
        currencies.size === 1 &&
        priced.includes(s) &&
        priced.every((other) => other === s || cents(other) > cents(s)) &&
        "Lowest complete price",
      timed.length > 1 &&
        timed.includes(s) &&
        timed.every((other) => other === s || other.minutes > s.minutes) &&
        "Shortest known travel time",
    ]
      .filter(Boolean)
      .join(" · "),
  );
}
