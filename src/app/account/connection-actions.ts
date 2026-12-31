"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { disconnectApp } from "@/lib/connect/connections";
import { getDatabase } from "@/lib/db";
import { requireSignedIn, runTripAction } from "@/lib/trip-action-core";

export async function disconnectConnectedApp(clientId: string) {
  return runTripAction(async () => {
    const id = z.string().min(1).max(200).parse(clientId);
    const viewer = await requireSignedIn();
    const db = getDatabase();
    if (!db) throw new Error("Saving isn’t available right now.");
    await disconnectApp(db, viewer.id, id);
    revalidatePath("/account");
  });
}
