import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { countryFromDestination, formatDateLabel } from "@/lib/dates";
import { getDatabase } from "@/lib/db";
import { recoveryPlans, travelerProfiles, tripBookingDetails, tripguardIncidents, tripguardMonitors, tripChoiceVotes, tripDecisions, tripPreferences, tripExpenses, tripFinances, tripTransitPlans, tripAgendaDayNotes, tripAgendaItems, tripAgendas, tripCities, tripDayNotes, tripFlights, tripHotels, tripInvitationAcceptances, tripInvitations, tripMembers, tripPlaces, trips } from "@/lib/db/schema";
import { mergeTravelerPreferences } from "@/lib/preferences";
import { groupVotes } from "@/lib/votes";
import { toDetailsMap } from "@/lib/booking-details";
import { envValue } from "@/lib/env";
import { loadTripInbox } from "@/lib/inbound/store";
import { describeConditionState, describeFlightState, type RecoveryPlanView, type TripGuardView } from "@/lib/tripguard/view";
import type { RecoveryOption } from "@/lib/recovery/options";
import { rightsForJourney } from "@/lib/recovery/rights";
import type { CityStop, Collaborator, DayNote, DayStopType, Flight, HotelStay, PlaceCategory, Trip, TripAgenda, TripViewer } from "@/lib/types";

function asIsoDate(value: string | Date) {
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

function toCollaborator(
  member: { userId: string; displayName: string; image: string | null; role: "owner" | "editor" },
  viewer?: TripViewer,
  email?: string | null,
): Collaborator {
  const isViewer = member.userId === viewer?.id;
  return {
    id: member.userId,
    name: (isViewer ? viewer?.name : member.displayName) || member.displayName || "Traveller",
    email: (isViewer ? viewer?.email : email) || email || null,
    image: (isViewer ? viewer?.image : member.image) ?? member.image,
    role: member.role,
  };
}

async function emailsByMember(
  db: NonNullable<ReturnType<typeof getDatabase>>,
  tripIds: string[],
  viewer?: TripViewer,
) {
  const emails = new Map<string, string>();
  if (viewer?.id && viewer.email) {
    for (const tripId of tripIds) emails.set(`${tripId}:${viewer.id}`, viewer.email);
  }
  if (!tripIds.length) return emails;
  try {
    const rows = await db
      .select({
        tripId: tripInvitationAcceptances.tripId,
        userId: tripInvitationAcceptances.userId,
        email: tripInvitations.email,
      })
      .from(tripInvitationAcceptances)
      .innerJoin(tripInvitations, eq(tripInvitationAcceptances.invitationId, tripInvitations.id))
      .where(inArray(tripInvitationAcceptances.tripId, tripIds));
    for (const row of rows) {
      if (!row.email) continue;
      const key = `${row.tripId}:${row.userId}`;
      if (!emails.has(key)) emails.set(key, row.email);
    }
  } catch {
    // Invitation tables are optional on older databases.
  }
  return emails;
}

function sortPlanners<T extends { role: "owner" | "editor"; joinedAt?: Date | string }>(members: T[]) {
  return [...members].sort((left, right) => {
    if (left.role === right.role) return 0;
    return left.role === "owner" ? -1 : 1;
  });
}

function destinationParts(destination: string) {
  const parts = destination.split(",").map((part) => part.trim()).filter(Boolean);
  return {
    name: parts[0] || destination,
    country: parts.length > 1 ? parts.at(-1) ?? "" : countryFromDestination(destination),
  };
}

function isPlanningSchemaMissing(error: unknown) {
  const message = error instanceof Error ? `${error.message} ${error.cause ?? ""}` : String(error);
  return /trip_cities|trip_day_notes|city_id|planned_date|day_sort_order|relation .* does not exist|column .* does not exist/i.test(message);
}

function isAgendaSchemaMissing(error: unknown) {
  const message = error instanceof Error ? `${error.message} ${error.cause ?? ""}` : String(error);
  return /trip_agendas|trip_agenda_day_notes|trip_agenda_items|agenda/i.test(message);
}

const baseExpenseColumns = {
  id: tripExpenses.id, title: tripExpenses.title, amountCents: tripExpenses.amountCents,
  paidBy: tripExpenses.paidBy, split: tripExpenses.split, spentOn: tripExpenses.spentOn,
};

/** Reads expenses, falling back to the original columns while migration 0017 (currency, payments) is pending. */
async function loadExpenses(db: NonNullable<ReturnType<typeof getDatabase>>, tripId: string) {
  const query = (columns: typeof baseExpenseColumns) => db.select(columns).from(tripExpenses).where(eq(tripExpenses.tripId, tripId)).orderBy(tripExpenses.createdAt);
  try {
    return await db.select({ ...baseExpenseColumns, kind: tripExpenses.kind, currency: tripExpenses.currency, rate: tripExpenses.rate })
      .from(tripExpenses).where(eq(tripExpenses.tripId, tripId)).orderBy(tripExpenses.createdAt);
  } catch (error) {
    const message = error instanceof Error ? `${error.message} ${error.cause ?? ""}` : String(error);
    if (!/column .* does not exist|"kind"|"rate"|"currency"/i.test(message)) throw error;
    return (await query(baseExpenseColumns)).map((expense) => ({ ...expense, kind: "expense", currency: null, rate: 1 }));
  }
}

function isFlightSchemaMissing(error: unknown) {
  const message = error instanceof Error ? `${error.message} ${error.cause ?? ""}` : String(error);
  return /trip_flights|arrival_date|departure_airport|arrival_airport|departure_time|arrival_time|relation .* does not exist|column .* does not exist/i.test(message);
}

function isHotelSchemaMissing(error: unknown) {
  const message = error instanceof Error ? `${error.message} ${error.cause ?? ""}` : String(error);
  return /trip_hotels|relation .* does not exist|column .* does not exist/i.test(message);
}

function toHotelStay(hotel: {
  id: string;
  cityId: string | null;
  name: string;
  address: string;
  longitude: number;
  latitude: number;
  startDate: string | Date;
  endDate: string | Date;
  status?: string | null;
  roomType?: string | null;
  guestCount?: number | null;
  rating?: number | null;
  reviewCount?: number | null;
  priceCents?: number | null;
  currency?: string | null;
  priceIncludesTaxes?: boolean | null;
  cancellationDeadline?: string | null;
  timezone?: string | null;
  refundable?: boolean | null;
  sourceUrl?: string | null;
  creditCents?: number | null;
}): HotelStay {
  return {
    id: hotel.id,
    cityId: hotel.cityId,
    name: hotel.name,
    address: hotel.address,
    coordinates: [Number(hotel.longitude), Number(hotel.latitude)] as [number, number],
    startDate: asIsoDate(hotel.startDate),
    endDate: asIsoDate(hotel.endDate),
    status: hotel.status === "shortlisted" || hotel.status === "booked" ? hotel.status : "planned",
    roomType: hotel.roomType ?? "",
    guestCount: hotel.guestCount ?? null,
    rating: hotel.rating == null ? null : Number(hotel.rating),
    reviewCount: hotel.reviewCount ?? null,
    priceCents: hotel.priceCents ?? null,
    currency: hotel.currency ?? null,
    priceIncludesTaxes: hotel.priceIncludesTaxes ?? true,
    cancellationDeadline: hotel.cancellationDeadline ?? null,
    timezone: hotel.timezone ?? null,
    refundable: hotel.refundable ?? null,
    sourceUrl: hotel.sourceUrl ?? null,
    creditCents: hotel.creditCents ?? null,
  };
}

function isUniqueConstraintError(error: unknown) {
  const message = error instanceof Error ? `${error.message} ${error.cause ?? ""}` : String(error);
  return /duplicate key|trip_cities_trip_sort_unique/i.test(message);
}

function toCityStop(row: {
  id: string;
  name: string;
  country: string;
  startDate?: string | Date | null;
  endDate?: string | Date | null;
  sortOrder: number;
}): CityStop {
  return {
    id: row.id,
    name: row.name,
    country: row.country,
    startDate: row.startDate ? asIsoDate(row.startDate) : null,
    endDate: row.endDate ? asIsoDate(row.endDate) : null,
    sortOrder: row.sortOrder,
  };
}

function fallbackCity(row: { id: string; destination: string; startDate?: string | Date | null; endDate?: string | Date | null }): CityStop {
  const destination = destinationParts(row.destination);
  return {
    id: `${row.id}-primary-city`,
    name: destination.name,
    country: destination.country,
    startDate: row.startDate ? asIsoDate(row.startDate) : null,
    endDate: row.endDate ? asIsoDate(row.endDate) : null,
    sortOrder: 0,
  };
}

function formatCitySummary(cities: CityStop[], fallback: string) {
  if (!cities.length) return fallback;
  if (cities.length === 1) return cities[0].name;
  return `${cities[0].name} + ${cities.length - 1} ${cities.length === 2 ? "city" : "cities"}`;
}

function toTrip(row: {
  id: string;
  title: string;
  destination: string;
  startDate: string | Date | null;
  endDate: string | Date | null;
  placeCount?: number;
  cities?: CityStop[];
  dayNotes?: DayNote[];
  flights?: Flight[];
  hotels?: HotelStay[];
  hotelBudgetCents?: number | null;
  hotelBudgetCurrency?: string | null;
  agenda?: TripAgenda;
  collaborators?: Collaborator[];
  revision?: number;
}): Trip {
  const startDate = row.startDate ? asIsoDate(row.startDate) : "";
  const endDate = row.endDate ? asIsoDate(row.endDate) : "";
  const placeCount = Math.max(0, Number(row.placeCount ?? 0));
  const cities = row.cities?.length ? row.cities : [fallbackCity(row)];
  return {
    id: row.id,
    title: row.title,
    destination: formatCitySummary(cities, row.destination),
    country: cities[0]?.country || countryFromDestination(row.destination),
    dateLabel: formatDateLabel(startDate, endDate),
    startDate,
    endDate,
    cities,
    dayNotes: row.dayNotes ?? [],
    flights: row.flights ?? [],
    hotels: row.hotels ?? [],
    hotelBudgetCents: row.hotelBudgetCents ?? null,
    hotelBudgetCurrency: row.hotelBudgetCurrency ?? null,
    ...(row.revision === undefined ? {} : { revision: row.revision }),
    agenda: row.agenda ?? { brief: "", dayNotes: [], items: [] },
    places: Array.from({ length: placeCount }, (_, index) => ({
      id: `${row.id}-place-${index}`,
      fsqPlaceId: "",
      cityId: null,
      name: "Saved place",
      address: "",
      neighborhood: "",
      category: "Other" as PlaceCategory,
      note: "",
      coordinates: [0, 0] as [number, number],
      saved: true,
      plannedDate: null,
      daySortOrder: 0,
      addedBy: "",
    })),
    collaborators: row.collaborators ?? [],
  };
}

export function toTripViewer(viewer: { id: string; name?: string | null; email?: string | null; image?: string | null }): TripViewer {
  return { id: viewer.id, name: viewer.name?.trim() || "Traveller", email: viewer.email, image: viewer.image };
}

export async function syncMemberProfile(viewer: TripViewer) {
  const db = getDatabase();
  if (!db) return;
  await db
    .update(tripMembers)
    .set({
      displayName: viewer.name.trim() || "Traveller",
      image: viewer.image || null,
    })
    .where(eq(tripMembers.userId, viewer.id));
}

export async function listViewerTrips(viewer: TripViewer): Promise<Trip[]> {
  const db = getDatabase();
  if (!db) return [];
  await syncMemberProfile(viewer);
  const rows = await db
    .select({
      id: trips.id,
      title: trips.title,
      destination: trips.destination,
      startDate: trips.startDate,
      endDate: trips.endDate,
      placeCount: sql<number>`(select count(*)::int from ${tripPlaces} where ${tripPlaces.tripId} = ${trips.id})`,
    })
    .from(tripMembers)
    .innerJoin(trips, eq(tripMembers.tripId, trips.id))
    .where(eq(tripMembers.userId, viewer.id))
    .orderBy(desc(trips.createdAt));
  if (!rows.length) return [];
  const tripIds = rows.map((row) => row.id);
  const members = await db
    .select({
      tripId: tripMembers.tripId,
      userId: tripMembers.userId,
      role: tripMembers.role,
      displayName: tripMembers.displayName,
      image: tripMembers.image,
    })
    .from(tripMembers)
    .where(inArray(tripMembers.tripId, tripIds));
  const emails = await emailsByMember(db, tripIds, viewer);
  let cities: {
    id: string;
    tripId: string;
    name: string;
    country: string;
    startDate: string | Date | null;
    endDate: string | Date | null;
    sortOrder: number;
  }[] = [];
  try {
    cities = await db
      .select({
        id: tripCities.id,
        tripId: tripCities.tripId,
        name: tripCities.name,
        country: tripCities.country,
        startDate: tripCities.startDate,
        endDate: tripCities.endDate,
        sortOrder: tripCities.sortOrder,
      })
      .from(tripCities)
      .where(inArray(tripCities.tripId, tripIds))
      .orderBy(tripCities.sortOrder);
  } catch (error) {
    if (!isPlanningSchemaMissing(error)) throw error;
  }
  const membersByTrip = new Map<string, typeof members>();
  for (const member of members) {
    const list = membersByTrip.get(member.tripId) ?? [];
    list.push(member);
    membersByTrip.set(member.tripId, list);
  }
  const citiesByTrip = new Map<string, CityStop[]>();
  for (const city of cities) {
    const list = citiesByTrip.get(city.tripId) ?? [];
    list.push(toCityStop(city));
    citiesByTrip.set(city.tripId, list);
  }
  return rows.map((row) =>
    toTrip({
      ...row,
      cities: citiesByTrip.get(row.id),
      collaborators: sortPlanners(membersByTrip.get(row.id) ?? []).map((member) => toCollaborator(member, viewer, emails.get(`${row.id}:${member.userId}`))),
    }),
  );
}

export async function getViewerTrip(tripId: string, viewer: TripViewer): Promise<Trip | null> {
  const db = getDatabase();
  if (!db) return null;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tripId)) return null;
  const [row] = await db
    .select({
      id: trips.id,
      title: trips.title,
      destination: trips.destination,
      startDate: trips.startDate,
      endDate: trips.endDate,
    })
    .from(trips)
    .innerJoin(tripMembers, and(eq(tripMembers.tripId, trips.id), eq(tripMembers.userId, viewer.id)))
    .where(eq(trips.id, tripId))
    .limit(1);
  if (!row) return null;
  let hotelBudgetCents: number | null = null;
  let hotelBudgetCurrency: string | null = null;
  try {
    const [budget] = await db
      .select({ hotelBudgetCents: trips.hotelBudgetCents, hotelBudgetCurrency: trips.hotelBudgetCurrency })
      .from(trips)
      .where(eq(trips.id, tripId))
      .limit(1);
    hotelBudgetCents = budget?.hotelBudgetCents ?? null;
    hotelBudgetCurrency = budget?.hotelBudgetCurrency ?? null;
  } catch (error) {
    if (!isHotelSchemaMissing(error) && !/hotel_budget/i.test(error instanceof Error ? `${error.message} ${error.cause ?? ""}` : String(error))) throw error;
  }
  let revision: number | undefined;
  try {
    const [current] = await db.select({ revision: trips.revision }).from(trips).where(eq(trips.id, tripId)).limit(1);
    revision = current?.revision;
  } catch {
    // Before the revision migration runs the trip simply has no revision yet.
  }
  await syncMemberProfile(viewer);
  const members = await db
    .select({
      userId: tripMembers.userId,
      role: tripMembers.role,
      displayName: tripMembers.displayName,
      image: tripMembers.image,
    })
    .from(tripMembers)
    .where(eq(tripMembers.tripId, tripId));
  const emails = await emailsByMember(db, [tripId], viewer);
  const trip = toTrip({
    ...row,
    revision,
    hotelBudgetCents,
    hotelBudgetCurrency,
    collaborators: sortPlanners(members).map((member) => toCollaborator(member, viewer, emails.get(`${tripId}:${member.userId}`))),
  });
  try {
    const memberIds = members.map((member) => member.userId);
    const [tripRows, profileRows] = await Promise.all([
      db.select({ userId: tripPreferences.userId, preferences: tripPreferences.preferences }).from(tripPreferences).where(eq(tripPreferences.tripId, tripId)),
      memberIds.length
        ? db.select({ userId: travelerProfiles.userId, preferences: travelerProfiles.preferences }).from(travelerProfiles).where(inArray(travelerProfiles.userId, memberIds))
        : Promise.resolve([]),
    ]);
    trip.travelers = mergeTravelerPreferences(
      sortPlanners(members).map((member) => ({ userId: member.userId, name: member.userId === viewer.id ? viewer.name || member.displayName : member.displayName })),
      tripRows,
      profileRows,
    );
    const voteRows = await db
      .select({ placeId: tripChoiceVotes.placeId, userId: tripChoiceVotes.userId })
      .from(tripChoiceVotes)
      .where(eq(tripChoiceVotes.tripId, tripId))
      .catch((error: unknown) => {
        if (/relation .* does not exist/i.test(error instanceof Error ? `${error.message} ${error.cause ?? ""}` : String(error))) return [];
        throw error;
      });
    const decisionRows = await db
      .select({ id: tripDecisions.id, text: tripDecisions.text, createdBy: tripDecisions.createdBy, createdByName: tripDecisions.createdByName, createdAt: tripDecisions.createdAt })
      .from(tripDecisions)
      .where(eq(tripDecisions.tripId, tripId))
      .orderBy(tripDecisions.createdAt)
      .catch((error: unknown) => {
        if (/relation .* does not exist/i.test(error instanceof Error ? `${error.message} ${error.cause ?? ""}` : String(error))) return [];
        throw error;
      });
    trip.decisions = decisionRows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
    const detailRows = await db
      .select({ kind: tripBookingDetails.kind, refId: tripBookingDetails.refId, confirmationCode: tripBookingDetails.confirmationCode, travelerIds: tripBookingDetails.travelerIds, source: tripBookingDetails.source, monitored: tripBookingDetails.monitored })
      .from(tripBookingDetails)
      .where(eq(tripBookingDetails.tripId, tripId))
      .catch((error: unknown) => {
        if (/relation .* does not exist/i.test(error instanceof Error ? `${error.message} ${error.cause ?? ""}` : String(error))) return [];
        throw error;
      });
    trip.bookingDetails = toDetailsMap(detailRows);
    trip.tripguard = await loadTripGuard(db, tripId);
    trip.inbox = await loadTripInbox(db, tripId).catch((error: unknown) => {
      if (/relation .* does not exist/i.test(error instanceof Error ? `${error.message} ${error.cause ?? ""}` : String(error))) return { address: null, available: false, messages: [] };
      throw error;
    });
    const names = new Map((trip.travelers ?? []).map((traveler) => [traveler.userId, traveler.name]));
    trip.choiceVotes = groupVotes(voteRows.map((row) => ({ ...row, name: names.get(row.userId) ?? "Someone" })));
  } catch (error) {
    // Before the preferences migration runs the group simply has none to show.
    if (!/relation .* does not exist/i.test(error instanceof Error ? `${error.message} ${error.cause ?? ""}` : String(error))) throw error;
  }
  let planningSchemaAvailable = true;
  let cityRows: {
    id: string;
    name: string;
    country: string;
    startDate: string | Date | null;
    endDate: string | Date | null;
    sortOrder: number;
  }[] = [];
  try {
    cityRows = await db
      .select({
        id: tripCities.id,
        name: tripCities.name,
        country: tripCities.country,
        startDate: tripCities.startDate,
        endDate: tripCities.endDate,
        sortOrder: tripCities.sortOrder,
      })
      .from(tripCities)
      .where(eq(tripCities.tripId, tripId))
      .orderBy(tripCities.sortOrder);
  } catch (error) {
    if (!isPlanningSchemaMissing(error)) throw error;
    planningSchemaAvailable = false;
  }
  if (planningSchemaAvailable && !cityRows.length) {
    const destination = destinationParts(row.destination);
    try {
      cityRows = await db
        .insert(tripCities)
        .values({
          tripId,
          name: destination.name,
          country: destination.country,
          startDate: row.startDate ? asIsoDate(row.startDate) : null,
          endDate: row.endDate ? asIsoDate(row.endDate) : null,
          sortOrder: 0,
        })
        .returning({
          id: tripCities.id,
          name: tripCities.name,
          country: tripCities.country,
          startDate: tripCities.startDate,
          endDate: tripCities.endDate,
          sortOrder: tripCities.sortOrder,
        });
    } catch (error) {
      if (!isUniqueConstraintError(error)) throw error;
      cityRows = await db
        .select({
          id: tripCities.id,
          name: tripCities.name,
          country: tripCities.country,
          startDate: tripCities.startDate,
          endDate: tripCities.endDate,
          sortOrder: tripCities.sortOrder,
        })
        .from(tripCities)
        .where(and(eq(tripCities.tripId, tripId), eq(tripCities.sortOrder, 0)))
        .limit(1);
    }
    await db
      .update(tripPlaces)
      .set({ cityId: cityRows[0].id })
      .where(and(eq(tripPlaces.tripId, tripId), isNull(tripPlaces.cityId)));
  }
  trip.cities = cityRows.map(toCityStop);
  if (!trip.cities.length) trip.cities = [fallbackCity(row)];
  trip.destination = formatCitySummary(trip.cities, row.destination);
  trip.country = trip.cities[0]?.country || countryFromDestination(row.destination);
  const basePlaceColumns = {
    id: tripPlaces.id,
    fsqPlaceId: tripPlaces.fsqPlaceId,
    name: tripPlaces.name,
    address: tripPlaces.address,
    neighborhood: tripPlaces.neighborhood,
    longitude: tripPlaces.longitude,
    latitude: tripPlaces.latitude,
    category: tripPlaces.category,
    note: tripPlaces.note,
    sourceUrl: tripPlaces.sourceUrl,
    saved: tripPlaces.saved,
    addedBy: tripPlaces.addedBy,
  };
  const selectPlannedPlaces = (hasDayChoices: boolean) => db.select({
    ...basePlaceColumns,
    cityId: tripPlaces.cityId,
    plannedDate: tripPlaces.plannedDate,
    daySortOrder: tripPlaces.daySortOrder,
    dayStopType: hasDayChoices ? tripPlaces.dayStopType : sql<DayStopType>`'must-do'`,
    dayChoiceGroup: hasDayChoices ? tripPlaces.dayChoiceGroup : sql<string | null>`null`,
    dayChoiceSelected: hasDayChoices ? tripPlaces.dayChoiceSelected : sql<boolean>`false`,
  }).from(tripPlaces).where(eq(tripPlaces.tripId, tripId)).orderBy(tripPlaces.sortOrder);
  let savedPlaces: Awaited<ReturnType<typeof selectPlannedPlaces>>;
  try {
    try {
      savedPlaces = await selectPlannedPlaces(true);
    } catch (error) {
      const message = error instanceof Error ? `${error.message} ${error.cause ?? ""}` : String(error);
      if (!/column .*day_(?:stop_type|choice_group|choice_selected).* does not exist/i.test(message)) throw error;
      savedPlaces = await selectPlannedPlaces(false);
    }
  } catch (error) {
    if (!isPlanningSchemaMissing(error)) throw error;
    planningSchemaAvailable = false;
    savedPlaces = (await db
      .select(basePlaceColumns)
      .from(tripPlaces)
      .where(eq(tripPlaces.tripId, tripId))
      .orderBy(tripPlaces.sortOrder)).map((place) => ({
        ...place,
        cityId: null,
        plannedDate: null,
        daySortOrder: 0,
        dayStopType: "must-do",
        dayChoiceGroup: null,
        dayChoiceSelected: false,
      }));
  }
  const namesByUser = new Map(
    trip.collaborators.flatMap((person) => (person.id ? [[person.id, person.name] as const] : [])),
  );
  if (planningSchemaAvailable) {
    const dayNotes = await db
      .select({
        id: tripDayNotes.id,
        cityId: tripDayNotes.cityId,
        plannedDate: tripDayNotes.plannedDate,
        note: tripDayNotes.note,
        sortOrder: tripDayNotes.sortOrder,
        addedBy: tripDayNotes.addedBy,
      })
      .from(tripDayNotes)
      .where(eq(tripDayNotes.tripId, tripId))
      .orderBy(tripDayNotes.plannedDate, tripDayNotes.sortOrder);
    trip.dayNotes = dayNotes.map((note) => ({
      id: note.id,
      cityId: note.cityId,
      plannedDate: asIsoDate(note.plannedDate),
      note: note.note,
      sortOrder: note.sortOrder,
      addedBy: namesByUser.get(note.addedBy) || note.addedBy,
    }));
  }
  try {
    const flights = await db
      .select({
        id: tripFlights.id,
        mode: tripFlights.mode,
        plannedDate: tripFlights.plannedDate,
        arrivalDate: tripFlights.arrivalDate,
        airline: tripFlights.airline,
        flightNumber: tripFlights.flightNumber,
        departureAirport: tripFlights.departureAirport,
        arrivalAirport: tripFlights.arrivalAirport,
        departureTime: tripFlights.departureTime,
        arrivalTime: tripFlights.arrivalTime,
      })
      .from(tripFlights)
      .where(eq(tripFlights.tripId, tripId))
      .orderBy(tripFlights.plannedDate, tripFlights.departureTime);
    trip.flights = flights.map((flight) => ({
      ...flight,
      mode: flight.mode === "train" || flight.mode === "bus" ? flight.mode : "flight",
      plannedDate: asIsoDate(flight.plannedDate),
      arrivalDate: asIsoDate(flight.arrivalDate),
    }));
  } catch (error) {
    if (!isFlightSchemaMissing(error)) throw error;
  }
  try {
    const hotels = await db.select({
      id: tripHotels.id, cityId: tripHotels.cityId, name: tripHotels.name, address: tripHotels.address,
      longitude: tripHotels.longitude, latitude: tripHotels.latitude, startDate: tripHotels.startDate, endDate: tripHotels.endDate,
      status: tripHotels.status, roomType: tripHotels.roomType, guestCount: tripHotels.guestCount, rating: tripHotels.rating,
      reviewCount: tripHotels.reviewCount, priceCents: tripHotels.priceCents, currency: tripHotels.currency,
      priceIncludesTaxes: tripHotels.priceIncludesTaxes, cancellationDeadline: tripHotels.cancellationDeadline,
      timezone: tripHotels.timezone, refundable: tripHotels.refundable, sourceUrl: tripHotels.sourceUrl, creditCents: tripHotels.creditCents,
    }).from(tripHotels).where(eq(tripHotels.tripId, tripId)).orderBy(tripHotels.startDate);
    trip.hotels = hotels.map(toHotelStay);
  } catch (error) {
    if (!isHotelSchemaMissing(error)) throw error;
    try {
      const hotels = await db.select({
        id: tripHotels.id, cityId: tripHotels.cityId, name: tripHotels.name, address: tripHotels.address,
        longitude: tripHotels.longitude, latitude: tripHotels.latitude, startDate: tripHotels.startDate, endDate: tripHotels.endDate,
      }).from(tripHotels).where(eq(tripHotels.tripId, tripId)).orderBy(tripHotels.startDate);
      trip.hotels = hotels.map(toHotelStay);
    } catch (fallbackError) {
      if (!isHotelSchemaMissing(fallbackError)) throw fallbackError;
    }
  }
  try {
    const [agendaRows, agendaDayNotes, agendaItems] = await Promise.all([
      db
        .select({ brief: tripAgendas.brief })
        .from(tripAgendas)
        .where(eq(tripAgendas.tripId, tripId))
        .limit(1),
      db
        .select({ id: tripAgendaDayNotes.id, plannedDate: tripAgendaDayNotes.plannedDate, note: tripAgendaDayNotes.note })
        .from(tripAgendaDayNotes)
        .where(eq(tripAgendaDayNotes.tripId, tripId))
        .orderBy(tripAgendaDayNotes.plannedDate),
      db
        .select({
          id: tripAgendaItems.id,
          plannedDate: tripAgendaItems.plannedDate,
          startTime: tripAgendaItems.startTime,
          placeId: tripAgendaItems.placeId,
          title: tripAgendaItems.title,
          completed: tripAgendaItems.completed,
          sortOrder: tripAgendaItems.sortOrder,
        })
        .from(tripAgendaItems)
        .where(eq(tripAgendaItems.tripId, tripId))
        .orderBy(tripAgendaItems.plannedDate, tripAgendaItems.sortOrder),
    ]);
    trip.agenda = {
      brief: agendaRows[0]?.brief ?? "",
      dayNotes: agendaDayNotes.map((note) => ({ id: note.id, plannedDate: asIsoDate(note.plannedDate), note: note.note })),
      items: agendaItems.map((item) => ({
        id: item.id,
        plannedDate: item.plannedDate ? asIsoDate(item.plannedDate) : null,
        startTime: item.startTime,
        placeId: item.placeId,
        title: item.title,
        completed: item.completed,
        sortOrder: item.sortOrder,
      })),
    };
  } catch (error) {
    if (!isAgendaSchemaMissing(error)) throw error;
  }
  try {
    trip.transitPlans = await db.select({
      id: tripTransitPlans.id, plannedDate: tripTransitPlans.plannedDate,
      from: tripTransitPlans.from, to: tripTransitPlans.to,
      departureTime: tripTransitPlans.departureTime, note: tripTransitPlans.note,
    }).from(tripTransitPlans).where(eq(tripTransitPlans.tripId, tripId)).orderBy(tripTransitPlans.createdAt);
  } catch (error) {
    // Older databases can still display trips until the additive migration is applied.
    const cause = (error as { cause?: { code?: string } })?.cause;
    if (cause?.code !== "42P01" && (error as { code?: string })?.code !== "42P01") throw error;
    trip.transitPlans = [];
  }
  try {
    const [settings, expenses] = await Promise.all([
      db.select({ currency: tripFinances.currency, people: tripFinances.people }).from(tripFinances).where(eq(tripFinances.tripId, tripId)).limit(1),
      loadExpenses(db, tripId),
    ]);
    if (settings[0] || expenses.length) {
      trip.finances = {
        currency: settings[0]?.currency ?? "USD",
        people: settings[0]?.people ?? [],
        expenses: expenses.map((expense) => ({
          ...expense,
          kind: expense.kind === "payment" ? "payment" as const : "expense" as const,
          rate: Number(expense.rate) || 1,
          spentOn: expense.spentOn ? asIsoDate(expense.spentOn) : null,
        })),
      };
    }
  } catch (error) {
    // Trips keep loading before the finance migration is applied; Money just starts empty.
    const message = error instanceof Error ? `${error.message} ${error.cause ?? ""}` : String(error);
    if (!/trip_finances|trip_expenses|relation .* does not exist|column .* does not exist/i.test(message)) throw error;
  }
  trip.places = savedPlaces.map((place) => ({
    id: place.id,
    fsqPlaceId: place.fsqPlaceId,
    cityId: place.cityId,
    name: place.name || "Saved place",
    address: place.address ?? "",
    neighborhood: place.neighborhood ?? "",
    category: place.category as PlaceCategory,
    note: place.note,
    sourceUrl: place.sourceUrl ?? undefined,
    coordinates: [Number(place.longitude), Number(place.latitude)] as [number, number],
    saved: place.saved,
    plannedDate: place.plannedDate ? asIsoDate(place.plannedDate) : null,
    daySortOrder: place.daySortOrder,
    dayStopType: place.dayStopType,
    dayChoiceGroup: place.dayChoiceGroup,
    dayChoiceSelected: place.dayChoiceSelected,
    addedBy: namesByUser.get(place.addedBy) || place.addedBy,
  }));
  return trip;
}

/** Open incidents, the last two weeks of closed ones, and every monitor's latest check. Missing tables mean none yet. */
async function loadTripGuard(db: NonNullable<ReturnType<typeof getDatabase>>, tripId: string): Promise<TripGuardView> {
  const enabled = Boolean(envValue("FLIGHTAWARE_API_KEY") || envValue("AERODATABOX_API_KEY"));
  try {
    const since = new Date(Date.now() - 14 * 86_400_000);
    const [incidents, monitors] = await Promise.all([
      db
        .select({ id: tripguardIncidents.id, kind: tripguardIncidents.kind, severity: tripguardIncidents.severity, title: tripguardIncidents.title, detail: tripguardIncidents.detail, subjectKey: tripguardIncidents.subjectKey, status: tripguardIncidents.status, detectedAt: tripguardIncidents.detectedAt, impact: tripguardIncidents.impact })
        .from(tripguardIncidents)
        .where(and(eq(tripguardIncidents.tripId, tripId), sql`(${tripguardIncidents.status} = 'open' or ${tripguardIncidents.detectedAt} > ${since})`))
        .orderBy(desc(tripguardIncidents.detectedAt))
        .limit(30),
      db
        .select({ subjectKey: tripguardMonitors.subjectKey, kind: tripguardMonitors.kind, lastCheckedAt: tripguardMonitors.lastCheckedAt, nextCheckAt: tripguardMonitors.nextCheckAt, activeUntil: tripguardMonitors.activeUntil, lastError: tripguardMonitors.lastError, lastState: tripguardMonitors.lastState })
        .from(tripguardMonitors)
        .where(eq(tripguardMonitors.tripId, tripId)),
    ]);
    const plans = incidents.length
      ? await db.select().from(recoveryPlans).where(inArray(recoveryPlans.incidentId, incidents.map((row) => row.id))).catch((error: unknown) => {
        if (/relation .* does not exist/i.test(error instanceof Error ? `${error.message} ${error.cause ?? ""}` : String(error))) return [];
        throw error;
      })
      : [];
    const planOf = new Map(plans.map((plan): [string, RecoveryPlanView] => [plan.incidentId, { id: plan.id, status: plan.status, summary: plan.summary, options: plan.options as RecoveryOption[], appliedOptionId: plan.appliedOptionId }]));
    // Passenger rights for open flight disruptions, from the journey's two airports.
    const disrupted = incidents.filter((row) => row.status === "open" && ["cancelled", "delay", "diverted"].includes(row.kind) && row.subjectKey.startsWith("journey:"));
    const journeyRows = disrupted.length
      ? await db.select({ id: tripFlights.id, departureAirport: tripFlights.departureAirport, arrivalAirport: tripFlights.arrivalAirport }).from(tripFlights).where(and(eq(tripFlights.tripId, tripId), inArray(tripFlights.id, disrupted.map((row) => row.subjectKey.slice("journey:".length)))))
      : [];
    const rightsOf = new Map(await Promise.all(disrupted.map(async (row) => {
      const journey = journeyRows.find((candidate) => `journey:${candidate.id}` === row.subjectKey);
      const delayMinutes = typeof (row.impact as { delayMinutes?: unknown })?.delayMinutes === "number" ? (row.impact as { delayMinutes: number }).delayMinutes : null;
      return [row.id, journey ? await rightsForJourney({ kind: row.kind, delayMinutes, departureAirport: journey.departureAirport, arrivalAirport: journey.arrivalAirport }) : []] as const;
    })));
    return {
      enabled,
      incidents: incidents.map((row) => ({ id: row.id, kind: row.kind, severity: row.severity, title: row.title, detail: row.detail, subjectKey: row.subjectKey, status: row.status, detectedAt: row.detectedAt.toISOString(), recovery: planOf.get(row.id) ?? null, rights: rightsOf.get(row.id) ?? [] })),
      checks: monitors.map((row) => ({
        subjectKey: row.subjectKey,
        kind: row.kind,
        lastCheckedAt: row.lastCheckedAt?.toISOString() ?? null,
        nextCheckAt: row.activeUntil.getTime() > Date.now() ? row.nextCheckAt.toISOString() : null,
        lastError: row.lastError,
        ...(row.kind === "flight" ? { summary: describeFlightState(row.lastState) } : describeConditionState(row.lastState)),
      })),
    };
  } catch (error) {
    if (/relation .* does not exist/i.test(error instanceof Error ? `${error.message} ${error.cause ?? ""}` : String(error))) return { enabled, incidents: [], checks: [] };
    throw error;
  }
}
