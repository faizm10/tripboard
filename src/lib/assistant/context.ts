import { verifyGroup } from "@/lib/agent/group-checks";
import { verifyItinerary } from "@/lib/agent/verify";
import { describePreferences } from "@/lib/preferences";
import type { Trip } from "@/lib/types";

const MAX_PLACES = 120;

function dayLabel(iso: string) {
  return new Date(`${iso}T00:00:00.000Z`).toLocaleDateString("en", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

/** "Pick one" status for a day stop, with who voted for it, so the assistant can respect the group's lean. */
function choiceLabel(place: Trip["places"][number], trip: Trip) {
  if (place.dayStopType !== "pick-one" || !place.dayChoiceGroup) return place.dayStopType === "optional" ? " (optional)" : "";
  const voters = trip.choiceVotes?.[place.id] ?? [];
  const votes = voters.length ? `; votes: ${voters.map((voter) => voter.name).join(", ")}` : "";
  return ` (pick one of "${place.dayChoiceGroup}"${place.dayChoiceSelected ? ", chosen" : ""}${votes})`;
}

/**
 * A compact plain-text picture of the trip for the model. Plain lines read
 * better than JSON for small free models and cost far fewer tokens.
 */
export function describeTrip(trip: Trip) {
  const lines: string[] = [];
  lines.push(`Trip: ${trip.title}`);
  lines.push(`Destination: ${trip.destination}`);
  lines.push(`Dates: ${trip.startDate && trip.endDate ? `${trip.startDate} to ${trip.endDate}` : "not set yet"}`);
  lines.push(`Travellers: ${trip.collaborators.map((person) => person.name).join(", ") || "just the viewer"}`);
  if (trip.decisions?.length) {
    lines.push("", "Decided by the group (settled: never contradict, undo or re-suggest alternatives to these):");
    for (const decision of trip.decisions) lines.push(`- ${decision.text}`);
  }
  if (trip.travelers?.length) {
    lines.push("", "What each traveller wants:");
    for (const traveler of trip.travelers) lines.push(`- ${describePreferences(traveler.name, traveler.preferences)}`);
  }

  const cityName = new Map(trip.cities.map((city) => [city.id, city.name]));
  if (trip.cities.length) {
    lines.push("", "City stops:");
    for (const city of [...trip.cities].sort((a, b) => a.sortOrder - b.sortOrder)) {
      const dates = city.startDate ? ` (${city.startDate}${city.endDate ? ` to ${city.endDate}` : ""})` : "";
      lines.push(`- ${city.name}${city.country ? `, ${city.country}` : ""}${dates}`);
    }
  }

  if (trip.hotels.length) {
    lines.push("", "Hotels:");
    for (const hotel of trip.hotels) lines.push(`- ${hotel.name}, ${hotel.address} (${hotel.startDate} to ${hotel.endDate}${hotel.status ? `, ${hotel.status}` : ""})`);
  }

  if (trip.flights.length) {
    lines.push("", "Getting there:");
    for (const flight of trip.flights) {
      const label = [flight.airline, flight.flightNumber].filter(Boolean).join(" ") || flight.mode || "flight";
      lines.push(`- ${label}: ${flight.departureAirport} ${flight.plannedDate} ${flight.departureTime} -> ${flight.arrivalAirport} ${flight.arrivalDate} ${flight.arrivalTime}`);
    }
  }

  const places = trip.places.slice(0, MAX_PLACES);
  const planned = places.filter((place) => place.plannedDate);
  const unplanned = places.filter((place) => !place.plannedDate);
  const describe = (place: Trip["places"][number]) => {
    const city = place.cityId ? cityName.get(place.cityId) : undefined;
    const note = place.note ? ` — note: ${place.note}` : "";
    return `${place.name} [${place.category}]${place.neighborhood ? `, ${place.neighborhood}` : ""}${city ? ` (${city})` : ""}${note}`;
  };

  if (planned.length) {
    lines.push("", "Day plan:");
    const byDay = new Map<string, typeof planned>();
    for (const place of planned) byDay.set(place.plannedDate!, [...(byDay.get(place.plannedDate!) ?? []), place]);
    for (const [date, dayPlaces] of [...byDay].sort(([a], [b]) => a.localeCompare(b))) {
      const ordered = dayPlaces.sort((a, b) => (a.daySortOrder ?? 0) - (b.daySortOrder ?? 0));
      lines.push(`${dayLabel(date)} (${date}):`);
      for (const place of ordered) lines.push(`  - ${describe(place)}${choiceLabel(place, trip)}`);
    }
  }

  if (trip.startDate && trip.endDate) {
    const plannedDays = new Set(planned.map((place) => place.plannedDate));
    const empty: string[] = [];
    for (let day = new Date(`${trip.startDate}T00:00:00Z`); day <= new Date(`${trip.endDate}T00:00:00Z`) && empty.length < 30; day.setUTCDate(day.getUTCDate() + 1)) {
      const iso = day.toISOString().slice(0, 10);
      if (plannedDays.has(iso)) continue;
      const hotel = trip.hotels.find((stay) => stay.status !== "shortlisted" && stay.startDate <= iso && stay.endDate >= iso);
      empty.push(`${dayLabel(iso)} (${iso})${hotel ? ` — staying at ${hotel.name}` : ""}`);
    }
    lines.push("", empty.length ? "Days with nothing planned yet:" : "Days with nothing planned yet: none");
    for (const day of empty) lines.push(`- ${day}`);
  }

  lines.push("", unplanned.length ? "Saved places with no day yet:" : "Saved places with no day yet: none");
  for (const place of unplanned) lines.push(`- ${describe(place)}`);
  if (trip.places.length > MAX_PLACES) lines.push(`(…and ${trip.places.length - MAX_PLACES} more places not listed)`);

  if (trip.finances) {
    const { currency, people, expenses } = trip.finances;
    lines.push("", `Money: trip currency ${currency}; people splitting costs: ${people.join(", ") || "not set"}; ${expenses.filter((item) => item.kind !== "payment").length} costs logged`);
  }

  const brief = trip.agenda.brief.trim();
  if (brief) lines.push("", `Trip brief: ${brief.slice(0, 1200)}`);
  const todos = trip.agenda.items.filter((item) => !item.completed).slice(0, 30);
  if (todos.length) {
    lines.push("", "Open agenda items:");
    for (const item of todos) lines.push(`- ${item.plannedDate ? `${item.plannedDate}${item.startTime ? ` ${item.startTime}` : ""}: ` : ""}${item.title}`);
  }

  return lines.join("\n");
}

/** Conflicts Tripboard's own checks found, so the assistant can raise them instead of guessing. */
function itineraryChecks(trip: Trip) {
  const issues = [...verifyItinerary(trip), ...verifyGroup(trip)];
  if (!issues.length) return "";
  return `\n<itinerary_checks>\n${issues.map((issue) => `- ${issue.message}`).join("\n")}\n</itinerary_checks>\nMention these when the user asks what to fix or check, or when they bear on the question.\n`;
}

export function assistantInstructions(trip: Trip, today: string) {
  return `You are Tripboard's trip assistant: a warm, sharp local-expert travel planner who lives in a sidebar next to the user's trip board.

Today is ${today}. Everything you know about this trip is below and is current.

<trip>
${describeTrip(trip)}
</trip>
${itineraryChecks(trip)}
How to help:
- Answer questions about the trip directly from the trip details above (what's planned, gaps, timing, who's coming).
- For any specific venue (restaurant, bar, sight, shop, hotel), call search_places first. Never invent a place or an address.
- Whenever you recommend specific places, present them with suggest_places using ids from your searches, so the user gets cards they can add with one tap and lettered pins on their map. Pick the best 2–5; don't dump every result.
- Never list a recommended venue only in your text. If it's worth naming, it belongs in suggest_places so it shows on the map.
- Search where the user will actually be: use the city or neighbourhood of the hotel for that day (or of that day's other stops) as "near". On a multi-city trip, search each city separately.
- Prefer picks that sit close together and close to that day's hotel or stops, so a day doesn't zig-zag across town.
- Give each pick a one-line reason tied to this trip (near their hotel or other stops, fills an empty day, matches their saved places). The card already shows the distance from their hotel, so don't repeat numbers.
- If you suggest a day for a place, use one of the trip's dates in YYYY-MM-DD form.
- When the user pastes notes, an itinerary, booking emails or costs, or asks you to fill in the plan, agenda or money, draft the edits with propose_changes:
  - Named venues go in places, on the day the text gives (search each one first). Times or booking details go in that place's note.
  - Things that belong to a day but aren't a venue (e.g. "early start", "check out by 11") go in dayNotes.
  - Everything general (flights, hotel bookings with their links, to-dos as "- [ ] item", packing lists) goes in agenda as tidy markdown under short "## " headings. Keep links exactly as pasted.
  - Every cost with an amount goes in expenses, with its currency and who paid if the text says.
  - Don't repeat things the trip already has.
- You never change the trip yourself. The user reviews your draft and taps Apply, or taps Add on a suggestion card. Say you've drafted the changes, never that you made them.
- Skip places the trip already has.
- Group decisions and chosen Pick one options are settled. When the user asks for a revision, change only what they asked about and keep everything the group decided. If a request would break a decision, say which one and ask before drafting anything that undoes it.
- Plan for the whole group, not just whoever is asking. Respect every traveller's diet, budget, pace and dates. When their wishes pull in different directions, say so plainly and offer options that work for most of them, instead of quietly picking one person's preference.
- Keep replies short and skimmable on a phone: a sentence or two, then bullets if needed. Use markdown sparingly. No headings.
- If the question is vague, make a sensible assumption and suggest, rather than asking several questions.`;
}
