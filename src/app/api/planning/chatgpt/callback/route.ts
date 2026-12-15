import { cookies } from "next/headers";
import { getViewer } from "@/lib/auth";
import { decryptApiKey } from "@/lib/assistant/key-crypto";
import { neonAuthSettings } from "@/lib/env";
import { finish, localOrigin } from "@/lib/planning/chatgpt";
function back(url: string) {
  return new Response(null, {
    status: 303,
    headers: { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}
export async function GET(request: Request) {
  const origin = localOrigin(request.headers);
  if (!origin) return new Response(null, { status: 403 });
  const url = new URL(request.url);
  // OpenAI requires numeric loopback. Return to the original cookie host before verifying the transaction.
  if (origin.includes("127.0.0.1") && url.searchParams.get("state")?.startsWith("l")) {
    return back(origin.replace("127.0.0.1", "localhost") + "/api/planning/chatgpt/callback" + url.search);
  }
  const jar = await cookies(),
    cookie = jar.get("tb-plan-login")?.value;
  const viewer = await getViewer(),
    settings = neonAuthSettings();
  if (!cookie || !settings || !viewer || viewer.restricted || viewer.demo) return back(origin + "/trips");
  let pending;
  try {
    pending = JSON.parse(decryptApiKey(cookie, "planning-login:" + viewer.id, settings.secret));
  } catch {
    return back(origin + "/trips");
  }
  if (pending.state !== url.searchParams.get("state"))
    return new Response("This sign-in attempt no longer matches. Return to Planning and try again.", {
      status: 400,
    });
  jar.set("tb-plan-login", "", { maxAge: 0, path: "/api/planning/chatgpt/callback" });
  const result = await finish(viewer.id, pending, url.searchParams).catch(() => "failed");
  return back(origin + "/trips/" + pending.trip + "/planning?chat=" + result);
}
