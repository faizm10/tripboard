import type { CityStop, HotelStay, HotelStayStatus } from "@/lib/types";

export function hotelStatus(stay: Pick<HotelStay, "status">): HotelStayStatus {
  return stay.status === "shortlisted" || stay.status === "booked" ? stay.status : "planned";
}

/** Planned and booked stays count toward the trip. Shortlisted stays stay as backups. */
export function isSelectedStay(stay: Pick<HotelStay, "status">) {
  return hotelStatus(stay) !== "shortlisted";
}

export function selectedStays(hotels: HotelStay[]) {
  return hotels.filter(isSelectedStay);
}

export function stayNights(startDate: string, endDate: string) {
  const nights = Math.round((Date.parse(endDate) - Date.parse(startDate)) / 86_400_000);
  return Number.isFinite(nights) ? Math.max(0, nights) : 0;
}

export function staysOverlap(left: Pick<HotelStay, "startDate" | "endDate">, right: Pick<HotelStay, "startDate" | "endDate">) {
  return left.startDate < right.endDate && right.startDate < left.endDate;
}

export function hotelCityName(stay: HotelStay, cities: CityStop[], fallback: string) {
  return cities.find((city) => city.id === stay.cityId)?.name || fallback;
}

export function groupStaysByCity(hotels: HotelStay[], cities: CityStop[], fallbackCity: string) {
  const groups = new Map<string, { cityId: string | null; city: string; stays: HotelStay[] }>();
  const order = [...cities].sort((left, right) => left.sortOrder - right.sortOrder);
  for (const city of order) groups.set(city.id, { cityId: city.id, city: city.name, stays: [] });
  for (const stay of hotels.toSorted((left, right) => left.startDate.localeCompare(right.startDate) || left.name.localeCompare(right.name))) {
    const cityId = stay.cityId && groups.has(stay.cityId) ? stay.cityId : null;
    const key = cityId ?? "other";
    const group = groups.get(key) ?? { cityId: null, city: fallbackCity || "Other stays", stays: [] };
    group.stays.push(stay);
    groups.set(key, group);
  }
  return [...groups.values()].filter((group) => group.stays.length);
}

/** Full-stay prices of selected stays. Backups and unverified credits stay out of the total. */
export function selectedStayTotalCents(hotels: HotelStay[]) {
  return selectedStays(hotels).reduce((sum, stay) => sum + (stay.priceCents ?? 0), 0);
}

export function budgetRemainderCents(totalCents: number, budgetCents?: number | null) {
  if (budgetCents == null) return null;
  return budgetCents - totalCents;
}

/**
 * Selecting a stay plans it. It never marks the stay booked.
 * Overlapping selected stays in the same city become shortlisted backups.
 */
export function selectStay(hotels: HotelStay[], stayId: string): HotelStay[] {
  const chosen = hotels.find((stay) => stay.id === stayId);
  if (!chosen) return hotels;
  return hotels.map((stay) => {
    if (stay.id === stayId) return { ...stay, status: hotelStatus(stay) === "booked" ? "booked" : "planned" };
    if (!isSelectedStay(stay) || hotelStatus(stay) === "booked") return stay;
    if ((stay.cityId ?? null) !== (chosen.cityId ?? null)) return stay;
    if (!staysOverlap(stay, chosen)) return stay;
    return { ...stay, status: "shortlisted" };
  });
}

export function shortlistStay(hotels: HotelStay[], stayId: string): HotelStay[] {
  return hotels.map((stay) => stay.id === stayId && hotelStatus(stay) !== "booked" ? { ...stay, status: "shortlisted" } : stay);
}

/** The stay a day should start from: a check-in that day wins, then a stay still underway. */
export function hotelOnDay(hotels: HotelStay[], date: string) {
  const selected = selectedStays(hotels);
  return selected.find((stay) => stay.startDate === date)
    ?? selected.find((stay) => stay.startDate < date && stay.endDate >= date)
    ?? null;
}

export type AgendaHotelEvent = {
  id: string;
  hotelId: string;
  kind: "check-in" | "check-out";
  date: string;
  title: string;
  city?: string;
};

/** Check-in and check-out lines derived from selected hotel records, one pair per stay. */
export function agendaHotelEvents(hotels: HotelStay[], cities: CityStop[] = [], fallbackCity = ""): AgendaHotelEvent[] {
  return selectedStays(hotels)
    .toSorted((left, right) => left.startDate.localeCompare(right.startDate) || left.name.localeCompare(right.name))
    .flatMap((stay) => {
      const city = hotelCityName(stay, cities, fallbackCity);
      return [
        { id: `${stay.id}:check-in`, hotelId: stay.id, kind: "check-in" as const, date: stay.startDate, title: stay.name, city },
        { id: `${stay.id}:check-out`, hotelId: stay.id, kind: "check-out" as const, date: stay.endDate, title: stay.name, city },
      ];
    })
    .toSorted((left, right) => left.date.localeCompare(right.date) || (left.kind === "check-out" ? -1 : 1) || left.title.localeCompare(right.title));
}

export function formatStayRange(startDate: string, endDate: string) {
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T00:00:00.000Z`);
  const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
  const startLabel = start.toLocaleDateString("en", { month: "short", day: "numeric", year: sameYear ? undefined : "numeric", timeZone: "UTC" });
  const endLabel = end.toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return `${startLabel}–${endLabel}`;
}

export function formatCancellation(deadline?: string | null, timezone?: string | null) {
  if (!deadline) return "";
  const [date, time] = deadline.split("T");
  if (!date) return "";
  const when = new Date(`${date}T${time || "00:00"}:00.000Z`);
  const day = when.toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const clock = time
    ? when.toLocaleTimeString("en", { hour: "numeric", minute: "2-digit", timeZone: "UTC" })
    : "";
  const zone = timezone === "Asia/Seoul" ? "Korea time" : timezone ? timezone.replaceAll("_", " ") : "property-local time";
  return [day, clock, zone].filter(Boolean).join(", ");
}

export function stayPriceLabel(stay: HotelStay, fallbackCurrency: string) {
  if (stay.priceCents == null) return "Price not set";
  const currency = stay.currency || fallbackCurrency;
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency }).format(stay.priceCents / 100);
  } catch {
    return `${(stay.priceCents / 100).toFixed(2)} ${currency}`;
  }
}
