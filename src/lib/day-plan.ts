import type { HotelStay, Place, RouteStop } from "@/lib/types";

export function isIncludedStop(place: Place) {
  if (place.dayStopType === "optional") return false;
  return place.dayStopType !== "pick-one" || Boolean(place.dayChoiceGroup && place.dayChoiceSelected);
}

export function placesOnDay(places: Place[], date: string) {
  return places.filter((place) => place.plannedDate === date)
    .sort((left, right) => (left.daySortOrder ?? 0) - (right.daySortOrder ?? 0));
}

export function includedStopsOnDay(places: Place[], date: string) {
  return placesOnDay(places, date).filter(isIncludedStop);
}

export function routeStopsForPlaces(places: Place[], hotel: HotelStay | null) {
  const stops: RouteStop[] = places.map(({ id, name, coordinates }) => ({ id, name, coordinates }));
  if (hotel) stops.unshift({ id: `hotel-${hotel.id}`, name: hotel.name, coordinates: hotel.coordinates });
  return stops;
}
