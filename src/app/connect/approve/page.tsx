import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { ApproveApp } from "@/components/connect/approve-app";
import { getViewer } from "@/lib/auth";
import { appLabel, connectBaseUrl, DRAFT_SCOPE, redirectTarget } from "@/lib/connect/config";
import { getDatabase } from "@/lib/db";
import { oauthClients } from "@/lib/db/auth-schema";

export const metadata: Metadata = { title: "Connect an app", robots: { index: false } };
export const dynamic = "force-dynamic";

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

/** Asks before an app gets access. The answer goes to Better Auth, which checks the signed request itself. */
export default async function ApprovePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const viewer = await getViewer();
  if (viewer?.restricted) redirect("/sign-in?restricted=1");
  if (!viewer || viewer.demo) redirect("/sign-in");
  const db = getDatabase();
  const [client] = db && connectBaseUrl()
    ? await db.select({ name: oauthClients.name, redirectUris: oauthClients.redirectUris }).from(oauthClients).where(eq(oauthClients.clientId, one(params.client_id))).limit(1)
    : [];
  const target = redirectTarget(one(params.redirect_uri));
  // The host shown must be one the app registered, so an edited link can't display a friendlier one.
  const registered = client?.redirectUris.some((uri) => redirectTarget(uri)?.label === target?.label);

  return (
    <AuthShell eyebrow="connected apps" lede="Ask about your trips where you already chat, and send ideas back to the board as drafts." switchHref="/trips" switchLabel="Your trips" title="Bring your own AI.">
      {client && target && registered ? (
        <ApproveApp canDraft={one(params.scope).split(" ").includes(DRAFT_SCOPE)} email={viewer.email ?? ""} known={target.known} name={appLabel(client.name)} returnsTo={target.label} />
      ) : (
        <div className="auth-panel">
          <p className="eyebrow">Connect an app</p>
          <h1>This link didn&rsquo;t work.</h1>
          <p className="auth-lede">It may be out of date. Go back to the app and start connecting to Tripboard again.</p>
        </div>
      )}
    </AuthShell>
  );
}
