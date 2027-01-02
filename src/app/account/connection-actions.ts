"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ClaudeConnection } from "@/lib/connect/claude-guide";
import { connectBaseUrl, mcpUrl } from "@/lib/connect/config";
import { disconnectApp, listConnections } from "@/lib/connect/connections";
import { getDatabase } from "@/lib/db";
import { isMissingRelation, requireSignedIn, runTripAction } from "@/lib/trip-action-core";

/** Whether the signed-in person has connected Claude, and the address to connect it with. */
export async function getClaudeConnection() {
  return runTripAction(async (): Promise<ClaudeConnection> => {
    const viewer = await requireSignedIn();
    const db = getDatabase();
    const base = connectBaseUrl();
    if (!db || !base) return { address: null, status: "none" };
    // Null means the connected-app tables aren't there yet, so there is nothing to connect to.
    const connections = await listConnections(db, viewer.id).catch((error: unknown) => {
      if (isMissingRelation(error)) return null;
      throw error;
    });
    if (!connections) return { address: null, status: "none" };
    const claude = connections.filter((connection) => connection.app === "claude");
    return { address: mcpUrl(base), status: claude.some((connection) => connection.canDraft) ? "ready" : claude.length ? "read-only" : "none" };
  });
}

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
