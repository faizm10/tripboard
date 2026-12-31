import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountAiKeys } from "@/components/account/account-ai-keys";
import { AccountAssistant } from "@/components/account/account-assistant";
import { AccountConnections } from "@/components/account/account-connections";
import { AccountNotifications } from "@/components/account/account-notifications";
import { AccountPanel } from "@/components/account/account-panel";
import { getImessageLink, getNotificationSettings, DEFAULT_NOTIFICATION_SETTINGS } from "@/lib/notify/settings";
import { photonConfig } from "@/lib/notify/photon";
import { vapidPublicKey } from "@/lib/notify/push";
import { AppHeader } from "@/components/site/app-header";
import { SiteFooter } from "@/components/site/site-footer";
import { listApiKeys } from "@/lib/assistant/api-keys";
import { getSaveConversations, getUsageSummary, listConversations } from "@/lib/assistant/store";
import { getViewer } from "@/lib/auth";
import { connectBaseUrl, mcpUrl } from "@/lib/connect/config";
import { listConnections } from "@/lib/connect/connections";
import { getDatabase } from "@/lib/db";
import { aiKeysSecret } from "@/lib/env";
import { isMissingRelation } from "@/lib/trip-action-core";

export const metadata: Metadata = { title: "Your account" };
export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const viewer = await getViewer();
  if (!viewer || viewer.restricted) redirect("/sign-in?restricted=1");

  const name = viewer.name?.trim() || "Traveller";
  const email = viewer.email ?? "";
  const notificationSettings = viewer.demo ? DEFAULT_NOTIFICATION_SETTINGS : await getNotificationSettings(viewer.id);
  const imessage = await getImessageLink(viewer.id, !viewer.demo && Boolean(photonConfig()));
  const [saving, usage, conversations, apiKeys] = viewer.demo
    ? [false, await getUsageSummary(viewer.id), [], []]
    : await Promise.all([getSaveConversations(viewer.id), getUsageSummary(viewer.id), listConversations(viewer.id), listApiKeys(viewer.id)]);

  const connectBase = viewer.demo ? null : connectBaseUrl();
  const db = viewer.demo ? null : getDatabase();
  // Null means the connected-app tables aren't there yet, so the section offers nothing to connect to.
  const connections = db
    ? await listConnections(db, viewer.id).catch((error: unknown) => {
        if (isMissingRelation(error)) return null;
        throw error;
      })
    : null;

  return (
    <main className="app-page">
      <AppHeader demo={viewer.demo} email={email} highlightNav={false} image={viewer.image} name={name} />
      <section className="account-shell">
        <p className="eyebrow">account</p>
        <h1>Your account.</h1>
        <p className="account-lede">This is how your name shows up on trips.</p>
        <AccountPanel demo={viewer.demo} email={email} image={viewer.image} name={name} />
        <AccountNotifications demo={viewer.demo} imessage={imessage} initial={notificationSettings} publicKey={vapidPublicKey()} />
        <AccountAssistant conversations={conversations} demo={viewer.demo} saving={saving} usage={usage} />
        <AccountAiKeys available={!viewer.demo && Boolean(aiKeysSecret())} demo={viewer.demo} keys={apiKeys} />
        <AccountConnections address={connectBase && connections ? mcpUrl(connectBase) : null} connections={connections ?? []} demo={viewer.demo} />
      </section>
      <SiteFooter />
    </main>
  );
}
