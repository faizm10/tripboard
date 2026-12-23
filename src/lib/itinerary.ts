import { includedStopsOnDay } from "@/lib/day-plan";
import { hotelOnDay, selectedStays } from "@/lib/hotels";
import { journeyInstants } from "@/lib/journey-time";
import type { DayNote, Flight, HotelStay, Place, Trip } from "@/lib/types";

export function addIsoDays(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export type ItineraryDay = {
  date: string;
  journeys: Flight[];
  hotel: HotelStay | null;
  places: Place[];
  notes: DayNote[];
};

/** Every day of the trip, plus any day a flight or hotel falls on, with what's planned for it in order. */
export function buildItinerary(trip: Pick<Trip, "startDate" | "endDate" | "flights" | "hotels" | "places" | "dayNotes">): { days: ItineraryDay[]; unplanned: Place[] } {
  const dates = new Set<string>();
  if (trip.startDate && trip.endDate) {
    for (let date = trip.startDate; date <= trip.endDate && dates.size < 60; date = addIsoDays(date, 1)) dates.add(date);
  }
  for (const flight of trip.flights) dates.add(flight.plannedDate);
  for (const hotel of selectedStays(trip.hotels)) dates.add(hotel.startDate);
  for (const place of trip.places) if (place.plannedDate) dates.add(place.plannedDate);
  const days = [...dates].sort().map((date) => ({
    date,
    journeys: trip.flights.filter((flight) => flight.plannedDate === date).sort((left, right) => left.departureTime.localeCompare(right.departureTime)),
    hotel: hotelOnDay(trip.hotels, date),
    places: includedStopsOnDay(trip.places, date),
    notes: trip.dayNotes.filter((note) => note.plannedDate === date).sort((left, right) => left.sortOrder - right.sortOrder),
  }));
  return { days, unplanned: trip.places.filter((place) => !place.plannedDate && place.saved) };
}

function escapeText(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Lines over 75 bytes continue on the next line with a leading space. */
function fold(line: string) {
  let folded = "";
  let bytes = 0;
  for (const character of line) {
    const length = Buffer.byteLength(character);
    if (bytes + length > 75) {
      folded += "\r\n ";
      bytes = 1;
    }
    folded += character;
    bytes += length;
  }
  return folded;
}

const compactDate = (iso: string) => iso.replaceAll("-", "");
const compactUtc = (iso: string) => iso.replace(/[-:]/g, "");

function journeyLabel(flight: Flight) {
  const mode = flight.mode === "train" ? "Train" : flight.mode === "bus" ? "Bus" : "Flight";
  return `${mode} ${flight.departureAirport} → ${flight.arrivalAirport}${flight.flightNumber ? ` (${flight.flightNumber})` : ""}`;
}

/**
 * A calendar of the trip with UTC journey times, date-only reminders for unresolved journeys,
 * and date-only events for stays and daily stops.
 */
export async function buildTripCalendar(trip: Trip, origin: string, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const events: string[][] = [];
  const event = (uid: string, fields: string[]) => events.push(["BEGIN:VEVENT", `UID:${uid}@usetripboard`, `DTSTAMP:${stamp}`, ...fields, "END:VEVENT"]);
  const tripUrl = `${origin}/trips/${trip.id}`;

  const journeyTimes = await Promise.all(trip.flights.map(journeyInstants));
  for (const [index, flight] of trip.flights.entries()) {
    const instants = journeyTimes[index];
    const booking = [flight.airline, flight.flightNumber].filter(Boolean).join(" ") || "Getting there";
    event(`journey-${flight.id}`, [
      ...(instants ? [
        `DTSTART:${compactUtc(instants.departure.toString({ smallestUnit: "second" }))}`,
        `DTEND:${compactUtc(instants.arrival.toString({ smallestUnit: "second" }))}`,
      ] : [
        `DTSTART;VALUE=DATE:${compactDate(flight.plannedDate)}`,
        `DTEND;VALUE=DATE:${compactDate(addIsoDays(flight.plannedDate, 1))}`,
        "TRANSP:TRANSPARENT",
      ]),
      `SUMMARY:${escapeText(journeyLabel(flight) + (instants ? "" : " · Time zone unknown"))}`,
      `LOCATION:${escapeText(flight.departureAirport)}`,
      `DESCRIPTION:${escapeText(instants ? booking : [
        booking,
        `Departure (local): ${flight.plannedDate} ${flight.departureTime} · ${flight.departureAirport}`,
        `Arrival (local): ${flight.arrivalDate} ${flight.arrivalTime} · ${flight.arrivalAirport}`,
      ].join("\n"))}`,
    ]);
  }
  for (const hotel of selectedStays(trip.hotels)) {
    event(`hotel-${hotel.id}`, [
      `DTSTART;VALUE=DATE:${compactDate(hotel.startDate)}`,
      `DTEND;VALUE=DATE:${compactDate(addIsoDays(hotel.endDate, 1))}`,
      `SUMMARY:${escapeText(`Stay: ${hotel.name}`)}`,
      `LOCATION:${escapeText(hotel.address || hotel.name)}`,
      "TRANSP:TRANSPARENT",
    ]);
  }
  for (const day of buildItinerary(trip).days) {
    if (!day.places.length && !day.notes.length) continue;
    const names = day.places.map((place) => place.name);
    const summary = names.length ? `${trip.title}: ${names.slice(0, 2).join(", ")}${names.length > 2 ? ` +${names.length - 2}` : ""}` : `${trip.title}: day notes`;
    const description = [
      ...day.places.map((place, index) => `${index + 1}. ${place.name}${place.address ? ` · ${place.address}` : ""}${place.note ? ` · ${place.note}` : ""}`),
      ...day.notes.map((note) => `Note: ${note.note}`),
      "",
      `Open in Tripboard: ${tripUrl}`,
    ].join("\n");
    event(`day-${trip.id}-${day.date}`, [
      `DTSTART;VALUE=DATE:${compactDate(day.date)}`,
      `DTEND;VALUE=DATE:${compactDate(addIsoDays(day.date, 1))}`,
      `SUMMARY:${escapeText(summary)}`,
      `DESCRIPTION:${escapeText(description)}`,
      ...(day.places[0]?.address ? [`LOCATION:${escapeText(day.places[0].address)}`] : []),
      `URL:${tripUrl}`,
      "TRANSP:TRANSPARENT",
    ]);
  }

  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Tripboard//Trip calendar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${escapeText(trip.title)}`, ...events.flat(), "END:VCALENDAR"]
    .map(fold)
    .join("\r\n") + "\r\n";
}
