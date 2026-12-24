import { getViewer } from "@/lib/auth";
import { getDatabase } from "@/lib/db";
import { memberTripRevision } from "@/lib/trip-revision";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

/**
 * The trip's revision number, polled every few seconds by open boards. It reads one integer, so it
 * stays cheap; the board fetches the full activity list only when the number moves.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  const { tripId } = await params;
  const viewer = await getViewer();
  const db = getDatabase();
  if (!viewer || viewer.demo || !db || !/^[0-9a-f-]{36}$/i.test(tripId)) return Response.json({ revision: null }, { headers });
  if (viewer.restricted) return Response.json({ error: "Your account has been restricted." }, { status: 403, headers });
  const revision = await memberTripRevision(db, tripId, viewer.id);
  return Response.json({ revision }, { headers });
}
