import { cookies } from "next/headers";
import { z } from "zod";
import { getViewer } from "@/lib/auth";
import { encryptApiKey } from "@/lib/assistant/key-crypto";
import { neonAuthSettings } from "@/lib/env";
import { memberTrip } from "@/lib/planning/store";
import { authorize, disconnect, localOrigin } from "@/lib/planning/chatgpt";

export async function POST(req: Request) {
  const origin = localOrigin(req.headers),
    settings = neonAuthSettings();
  if (!origin || req.headers.get("origin") !== origin || !settings) return new Response(null, { status: 403 });
  const viewer = await getViewer();
  if (!viewer || viewer.demo || viewer.restricted) return new Response(null, { status: 401 });
  const data = z
    .object({
      trip: z.uuid(),
      client: z.string().min(1).max(256).optional(),
      action: z.enum(["connect", "disconnect"]),
    })
    .safeParse(Object.fromEntries(await req.formData()));
  if (!data.success || !(await memberTrip(data.data.trip, viewer.id))) return new Response(null, { status: 403 });
  const { trip, client, action } = data.data;
  if (action === "disconnect") {
    if (!client) return new Response(null, { status: 400 });
    const ok = await disconnect(viewer.id, client);
    return Response.redirect(
      origin + "/trips/" + trip + "/planning?chat=" + (ok ? "disconnected" : "revoke"),
      303,
    );
  }
  const { url, pending } = authorize(viewer.id, trip, origin, client);
  (await cookies()).set(
    "tb-plan-login",
    encryptApiKey(JSON.stringify(pending), "planning-login:" + viewer.id, settings.secret),
    { maxAge: 600, httpOnly: true, sameSite: "lax", path: "/api/planning/chatgpt/callback" },
  );
  return Response.redirect(url, 303);
}
