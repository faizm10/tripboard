import { headers } from "next/headers";
import { accountInfo, localOrigin } from "@/lib/planning/chatgpt";
import { getViewer } from "@/lib/auth";
import { listApiKeys } from "@/lib/assistant/api-keys";
import { notFound } from "next/navigation";
import { loadVisibleTrip } from "@/lib/trip-access";
import { isPersistedTripId } from "@/lib/types";
import { readBoard } from "@/lib/planning/store";
import { empty } from "@/lib/planning/plan";
import { Planning } from "./planning";
import "./planning.css";
export default async function PlanningPage({
  params,
  searchParams,
}: {
  searchParams: Promise<{ chat?: string }>;
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const trip = await loadVisibleTrip(tripId);
  if (!trip) notFound();
  const demo = !isPersistedTripId(trip.id);
  const viewer = await getViewer();
  const { chat } = await searchParams;
  return (
    <Planning
      trip={{
        id: trip.id,
        title: trip.title,
        start: trip.startDate,
        end: trip.endDate,
        destination: trip.destination,
      }}
      initial={demo ? empty : await readBoard(trip.id)}
      providers={viewer && !demo ? (await listApiKeys(viewer.id)).map((k) => k.provider) : []}
      web={Boolean(process.env.FIRECRAWL_API_KEY)}
      account={viewer && !demo && localOrigin(await headers()) ? accountInfo(viewer.id) : undefined}
      chatResult={typeof chat === "string" ? chat : undefined}
      demo={demo}
    />
  );
}
