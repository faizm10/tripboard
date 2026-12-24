import type { ImportedBookings, ImportedHotel, ImportedJourney } from "@/lib/booking-import";

/** What an eval case expects. Fields left out aren't scored, so fixtures only pin what the email states. */
export type ExpectedBookings = {
  journeys: (Partial<ImportedJourney> & Pick<ImportedJourney, "departureAirport" | "arrivalAirport" | "plannedDate">)[];
  hotels: (Partial<ImportedHotel> & Pick<ImportedHotel, "startDate" | "endDate">)[];
};

export type ExtractionScore = {
  expected: number;
  found: number;
  matched: number;
  precision: number;
  recall: number;
  fieldAccuracy: number;
  mistakes: string[];
};

const norm = (value: unknown) => String(value ?? "").toUpperCase().replace(/\s+/g, "");
const ratio = (part: number, whole: number) => (whole === 0 ? 1 : part / whole);

function journeyKey(journey: { departureAirport: string; arrivalAirport: string; plannedDate: string }) {
  return `${norm(journey.departureAirport)}>${norm(journey.arrivalAirport)}@${journey.plannedDate}`;
}

/** Stations are free text ("Porto" vs "Porto (Campanha bus terminal)"), so either containing the other counts. */
export function samePlace(want: string, got: string) {
  const left = norm(want);
  const right = norm(got);
  return Boolean(left && right && (left.includes(right) || right.includes(left)));
}

const LOOSE_FIELDS = new Set(["departureAirport", "arrivalAirport", "name"]);

/**
 * Scores one extraction: bookings are matched by route and date (journeys) or by dates (hotels), then every
 * field the fixture pins is compared. Precision penalises invented bookings; recall, missed ones.
 */
export function scoreExtraction(expected: ExpectedBookings, actual: ImportedBookings): ExtractionScore {
  const mistakes: string[] = [];
  let fields = 0;
  let correct = 0;
  let matched = 0;
  const compare = (label: string, want: Record<string, unknown>, got: Record<string, unknown>) => {
    for (const [field, value] of Object.entries(want)) {
      fields += 1;
      if (value === undefined) { fields -= 1; continue; }
      if (LOOSE_FIELDS.has(field) ? samePlace(String(value), String(got[field] ?? "")) : norm(got[field]) === norm(value)) correct += 1;
      else mistakes.push(`${label} ${field}: expected ${String(value)}, got ${String(got[field] ?? "")}`);
    }
  };
  const journeys = [...actual.journeys];
  for (const want of expected.journeys) {
    const index = journeys.findIndex((journey) => journey.plannedDate === want.plannedDate && samePlace(want.departureAirport, journey.departureAirport) && samePlace(want.arrivalAirport, journey.arrivalAirport));
    if (index < 0) { mistakes.push(`missed journey ${journeyKey(want)}`); continue; }
    matched += 1;
    const [got] = journeys.splice(index, 1);
    compare(journeyKey(want), want, got);
  }
  const hotels = [...actual.hotels];
  for (const want of expected.hotels) {
    const index = hotels.findIndex((hotel) => hotel.startDate === want.startDate && hotel.endDate === want.endDate);
    if (index < 0) { mistakes.push(`missed hotel ${want.startDate}–${want.endDate}`); continue; }
    matched += 1;
    const [got] = hotels.splice(index, 1);
    compare(`hotel ${want.startDate}`, want, got);
  }
  const expectedCount = expected.journeys.length + expected.hotels.length;
  const found = actual.journeys.length + actual.hotels.length;
  return { expected: expectedCount, found, matched, precision: ratio(matched, found), recall: ratio(matched, expectedCount), fieldAccuracy: ratio(correct, fields), mistakes };
}

/** Totals across cases, weighting each booking equally. */
export function summarize(scores: ExtractionScore[]) {
  const sum = (pick: (score: ExtractionScore) => number) => scores.reduce((total, score) => total + pick(score), 0);
  return {
    cases: scores.length,
    precision: ratio(sum((score) => score.matched), sum((score) => score.found)),
    recall: ratio(sum((score) => score.matched), sum((score) => score.expected)),
    fieldAccuracy: scores.length ? sum((score) => score.fieldAccuracy) / scores.length : 1,
  };
}
