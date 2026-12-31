import { redirect } from "next/navigation";
import { AUTH_PATH, connectBaseUrl } from "@/lib/connect/config";
import { resumeAuthorizeQuery } from "@/lib/connect/resume";

export const dynamic = "force-dynamic";

/** Where an app's sign-in request lands when nobody is signed in: normal sign-in first, then back to the request. */
export default async function ConnectPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = resumeAuthorizeQuery(await searchParams);
  if (!connectBaseUrl() || !query) redirect("/account#connected-apps");
  redirect(`/sign-in?returnTo=${encodeURIComponent(`${AUTH_PATH}/oauth2/authorize?${query}`)}`);
}
