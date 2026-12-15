"use server";
import { z } from "zod";
import { getViewer } from "@/lib/auth";
import { memberTrip, writeBoard } from "@/lib/planning/store";
import { treeSchema } from "@/lib/planning/plan";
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
