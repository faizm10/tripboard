"use server";
import { z } from "zod";
import { getViewer } from "@/lib/auth";
import { memberTrip, readBoard, writeBoard } from "@/lib/planning/store";
import { pathTo, treeSchema } from "@/lib/planning/plan";
import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDatabase } from "@/lib/db";
import { AGENDA_MAX_LENGTH } from "@/lib/agenda";
import { bumpTripRevision } from "@/lib/trip-revision";

export async function savePlan(id: string, revision: number, input: unknown) {
  const viewer = await getViewer();
  if (
    !viewer ||
    viewer.demo ||
    viewer.restricted ||
    !z.uuid().safeParse(id).success ||
    !(await memberTrip(id, viewer.id))
  )
    return null;
  return writeBoard(id, z.int().nonnegative().parse(revision), treeSchema.parse(input));
}

export async function promote(id: string, revision: number, leaf: string) {
  const viewer = await getViewer();
  if (!viewer || viewer.demo || viewer.restricted || !z.uuid().safeParse(id).success) return null;
  const trip = await memberTrip(id, viewer.id);
  if (!trip) return null;
  const board = await readBoard(id);
  if (board.revision !== revision) return null;
  const fresh = pathTo(board.nodes, z.uuid().parse(leaf)).filter((n) => !board.applied.includes(n.id));
  if (!fresh.length) return null;
  const lines = fresh.map((n) => ({
    day: n.start && trip.start && trip.end && n.start >= trip.start && n.start <= trip.end ? n.start : null,
    note: [
      n.start,
      n.time,
      n.title,
      n.location,
      n.end && "→ " + n.end,
      n.arrival,
      n.amount !== undefined && n.currency + " " + n.amount,
      n.note,
      n.source,
      n.checked && "Checked " + n.checked,
    ]
      .filter(Boolean)
      .join(" · "),
  }));
  const brief =
    "\n\n## From Planning\n" +
    lines.map((l) => "- " + l.note.replace(/[\r\n]+/g, " ").replace(/[\\`*_{}[\]<>#|!~]/g, "\\$&")).join("\n");
  if (brief.length > AGENDA_MAX_LENGTH) return "full";
  const applied = [...board.applied, ...fresh.map((n) => n.id)];
  // Lock the reviewed revision and append both views in one atomic statement.
  const result = await getDatabase()!.execute(sql`
 with locked as (select trip_id from trip_plans where trip_id=${id} and revision=${revision} for update),
 agenda as (
 insert into trip_agendas(trip_id,brief) select trip_id,${brief} from locked
 on conflict(trip_id) do update set brief=trip_agendas.brief || excluded.brief,updated_at=now()
 where length(trip_agendas.brief)+length(excluded.brief)<=${AGENDA_MAX_LENGTH} returning trip_id),
 notes as (
 insert into trip_day_notes(trip_id,planned_date,note,added_by,sort_order)
 select agenda.trip_id,x.day,x.note,${viewer.id},coalesce((select max(sort_order) from trip_day_notes where trip_id=agenda.trip_id and planned_date=x.day),-1)+row_number() over ()
 from agenda cross join jsonb_to_recordset(${JSON.stringify(lines)}::jsonb) as x(day date,note text) where x.day is not null)
 update trip_plans set revision=revision+1, applied=${JSON.stringify(applied)}::jsonb from agenda
 where trip_plans.trip_id=agenda.trip_id returning revision`);
  if (!result.length) return (await readBoard(id)).revision === revision ? "full" : null;
  // The agenda and day notes changed, so open boards should see a new trip revision.
  await bumpTripRevision(getDatabase()!, id);
  revalidatePath("/trips/" + id);
  return { ...board, revision: revision + 1, applied };
}
