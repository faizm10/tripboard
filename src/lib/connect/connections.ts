import { and, desc, eq } from "drizzle-orm";
import { appLabel, DRAFT_SCOPE, knownApp, redirectTarget, type KnownApp } from "@/lib/connect/config";
import type { getDatabase } from "@/lib/db";
import { oauthAccessTokens, oauthClients, oauthConsents, oauthRefreshTokens } from "@/lib/db/auth-schema";

type Database = NonNullable<ReturnType<typeof getDatabase>>;

export type AppConnection = { clientId: string; app: KnownApp | null; name: string; from: string; canDraft: boolean; connectedAt: string };

export async function listConnections(db: Database, userId: string): Promise<AppConnection[]> {
  const rows = await db
    .select({ clientId: oauthConsents.clientId, name: oauthClients.name, redirectUris: oauthClients.redirectUris, scopes: oauthConsents.scopes, connectedAt: oauthConsents.createdAt })
    .from(oauthConsents)
    .innerJoin(oauthClients, eq(oauthClients.clientId, oauthConsents.clientId))
    .where(eq(oauthConsents.userId, userId))
    .orderBy(desc(oauthConsents.createdAt));
  return rows.map((row) => ({
    clientId: row.clientId,
    app: knownApp(row.redirectUris),
    name: appLabel(row.name),
    from: redirectTarget(row.redirectUris[0])?.label ?? "an unknown address",
    canDraft: row.scopes.includes(DRAFT_SCOPE),
    connectedAt: row.connectedAt.toISOString(),
  }));
}

/** Removes the permission and every token with it. Tokens still in the app's hands stop at the next call. */
export async function disconnectApp(db: Database, userId: string, clientId: string) {
  await db.transaction(async (tx) => {
    await tx.delete(oauthConsents).where(and(eq(oauthConsents.userId, userId), eq(oauthConsents.clientId, clientId)));
    await tx.delete(oauthAccessTokens).where(and(eq(oauthAccessTokens.userId, userId), eq(oauthAccessTokens.clientId, clientId)));
    await tx.delete(oauthRefreshTokens).where(and(eq(oauthRefreshTokens.userId, userId), eq(oauthRefreshTokens.clientId, clientId)));
  });
}
