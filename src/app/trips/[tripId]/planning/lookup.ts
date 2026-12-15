"use server";
import { z } from "zod";
import { getViewer } from "@/lib/auth";
import { memberTrip } from "@/lib/planning/store";
import { routeInput, routes, placesInput, venues } from "@/lib/planning/research";
import { research } from "@/lib/planning/agents";
import { ASSISTANT_PROVIDERS } from "@/lib/assistant/providers";
import type { Option } from "@/lib/planning/plan";
export async function lookup(
  id: string,
  mode: string,
  input: unknown,
): Promise<{ paths: Option[][] } | { error: string }> {
  const viewer = await getViewer();
  if (
    !viewer ||
    viewer.restricted ||
    viewer.demo ||
    !z.uuid().safeParse(id).success ||
    !(await memberTrip(id, viewer.id))
  )
    return { error: "Sign in to a shared trip to research options." };
  try {
    if (mode === "agents") {
      const { provider, prompt } = z
        .object({ provider: z.enum(ASSISTANT_PROVIDERS), prompt: z.string().min(1).max(12000) })
        .parse(input);
      return { paths: await research(viewer.id, id, provider, prompt) };
    }
    if (mode === "routes" && !routeInput.safeParse(input).success)
      return { error: "Enter two locations and a valid date. Leave after is optional." };
    const options =
      mode === "venues" ? await venues(placesInput.parse(input)) : await routes(routeInput.parse(input));
    return { paths: options.map((n) => [n]) };
  } catch (error) {
    if (
      error instanceof Error &&
      /^(No direct or one-change|No departures after|Check the two|No Google|Specify a city|City not found|Live place|Timetable unavailable)/.test(
        error.message,
      )
    )
      return { error: error.message };
    if (mode === "routes")
      return {
        error: "The transit service couldn’t return a timetable. Try again or check the operator directly.",
      };
    return {
      error:
        mode === "agents"
          ? "Couldn’t build valid paths. Try a shorter request, another model or import from your AI."
          : "Couldn’t find options. Check the details and try again.",
    };
  }
}
