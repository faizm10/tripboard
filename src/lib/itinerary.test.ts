import { beforeAll, describe, expect, it } from "vitest";
import { buildItinerary, buildTripCalendar } from "@/lib/itinerary";
import { getTrip } from "@/lib/demo-data";

const trip = getTrip("nyc-weekender");

describe("itinerary", () => {
  it("lists each trip day with its journeys, hotel, and places in order", () => {
    const { days } = buildItinerary(trip);
    expect(days[0].date).toBe(trip.startDate);
    expect(days.at(-1)!.date >= trip.endDate).toBe(true);
    const planned = days.flatMap((day) => day.places);
    expect(planned.every((place) => place.plannedDate)).toBe(true);
  });

  it("exports the same ordered route stops and waits for an explicit choice", async () => {
    const date = "2027-05-07";
    const place = { ...trip.places[0], address: "", note: "", plannedDate: date };
    const stops = [
      { ...place, id: "market", name: "Jagalchi", daySortOrder: 0 },
      { ...place, id: "songdo", name: "Songdo", daySortOrder: 1, dayStopType: "pick-one" as const, dayChoiceGroup: "Afternoon" },
      { ...place, id: "gamcheon", name: "Gamcheon", daySortOrder: 2, dayStopType: "pick-one" as const, dayChoiceGroup: "Afternoon" },
      { ...place, id: "taejongdae", name: "Taejongdae", daySortOrder: 3, dayStopType: "optional" as const },
      { ...place, id: "dinner", name: "Dinner", daySortOrder: 4 },
    ];

    for (const choice of [null, "gamcheon", "songdo"]) {
      const planned = { ...trip, places: stops.map((stop) => ({ ...stop, dayChoiceSelected: stop.id === choice })) };
      const itinerary = buildItinerary(planned).days.find((day) => day.date === date);
      const names = choice === "gamcheon" ? ["Jagalchi", "Gamcheon", "Dinner"]
        : choice === "songdo" ? ["Jagalchi", "Songdo", "Dinner"] : ["Jagalchi", "Dinner"];
      expect(itinerary?.places.map((stop) => stop.name)).toEqual(names);

      const calendar = (await buildTripCalendar(planned, "https://x.test")).replaceAll("\r\n ", "");
      expect(calendar).toContain(names.map((name, i) => `${i + 1}. ${name}`).join("\\n"));
      for (const excluded of ["Songdo", "Gamcheon", "Taejongdae"].filter((name) => !names.includes(name))) {
        expect(calendar).not.toContain(excluded);
      }
    }
  });
});

describe("trip calendar", () => {
  let ics: string;
  beforeAll(async () => {
    ics = await buildTripCalendar(trip, "https://usetripboard.vercel.app", new Date("2026-01-01T00:00:00Z"));
  });

  it("is a valid calendar with CRLF line endings and no long lines", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.trimEnd().endsWith("END:VCALENDAR")).toBe(true);
    expect(ics.split("\r\n").every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)?.length).toBe(ics.match(/END:VEVENT/g)?.length);
  });

  it("keeps hotel stays and day summaries date-only", () => {
    const hotel = trip.hotels[0];
    expect(ics).toContain(`DTSTART;VALUE=DATE:${hotel.startDate.replaceAll("-", "")}`);
    expect(ics).toContain(`UID:day-${trip.id}-${trip.startDate}@usetripboard\r\nDTSTAMP:20260101T000000Z\r\nDTSTART;VALUE=DATE:`);
  });

  it.each([
    {
      departureAirport: "ICN", plannedDate: "2027-05-07", departureTime: "19:05",
      arrivalAirport: "YYZ", arrivalDate: "2027-05-07", arrivalTime: "19:15",
      start: "20270507T100500Z", end: "20270507T231500Z",
    },
    {
      departureAirport: "YVR", plannedDate: "2027-04-29", departureTime: "12:30",
      arrivalAirport: "ICN", arrivalDate: "2027-04-30", arrivalTime: "16:15",
      start: "20270429T193000Z", end: "20270430T071500Z",
    },
  ])("exports $departureAirport → $arrivalAirport with the correct UTC start and end", async ({ start, end, ...flight }) => {
    const calendar = await buildTripCalendar({ ...trip, flights: [{ ...trip.flights[0], ...flight }] }, "https://x.test");
    expect(calendar).toContain(`DTSTART:${start}\r\nDTEND:${end}`);
  });

  it("keeps a journey with an unknown time zone as a date-only reminder", async () => {
    const flight = { ...trip.flights[0], departureAirport: "ZZZ", plannedDate: "2027-05-07", departureTime: "19:05" };
    const calendar = (await buildTripCalendar({ ...trip, flights: [flight] }, "https://x.test")).replaceAll("\r\n ", "");
    expect(calendar).toContain("DTSTART;VALUE=DATE:20270507\r\nDTEND;VALUE=DATE:20270508\r\nTRANSP:TRANSPARENT");
    expect(calendar).toContain("Time zone unknown");
    expect(calendar).toContain("Departure (local): 2027-05-07 19:05");
    expect(calendar).not.toContain("DTSTART:20270507T190500");
  });

  it("escapes commas and semicolons in text", async () => {
    const custom = { ...trip, title: "Rome; Florence, Venice" };
    expect(await buildTripCalendar(custom, "https://x.test")).toContain("X-WR-CALNAME:Rome\\; Florence\\, Venice");
  });
});

describe("subscribed calendar", () => {
  const date = "2027-05-07";
  const noted = {
    ...trip,
    places: [{ ...trip.places[0], name: "Jagalchi", note: "Door code 4821", plannedDate: date, daySortOrder: 0 }],
    dayNotes: [{ ...trip.dayNotes[0], id: "n1", note: "Booking ref QX7", plannedDate: date }],
  };
  const unfold = (ics: string) => ics.replaceAll("\r\n ", "");

  it.each(["items", "trip"] as const)("leaves notes out of the %s layout but keeps the plan", async (layout) => {
    const calendar = unfold(await buildTripCalendar(noted, "https://x.test", new Date(), layout));
    expect(calendar).toContain("Jagalchi");
    expect(calendar).not.toContain("4821");
    expect(calendar).not.toContain("QX7");
    expect(calendar).toContain("REFRESH-INTERVAL;VALUE=DURATION:PT1H");
  });

  it("still puts notes in the one-time download", async () => {
    const calendar = unfold(await buildTripCalendar(noted, "https://x.test"));
    expect(calendar).toContain("Door code 4821");
    expect(calendar).toContain("Booking ref QX7");
  });

  it("covers the whole trip with one event, through the last checkout", async () => {
    const calendar = await buildTripCalendar({
      ...trip, startDate: "2027-05-01", endDate: "2027-05-03", flights: [], places: [], dayNotes: [],
      hotels: [{ ...trip.hotels[0], startDate: "2027-05-01", endDate: "2027-05-05", status: "booked" }],
    }, "https://x.test", new Date(), "trip");
    expect(calendar.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(calendar).toContain("DTSTART;VALUE=DATE:20270501\r\nDTEND;VALUE=DATE:20270506");
  });
});
