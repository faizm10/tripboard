"use client";

import {
  ArrowRight,
  BedDouble,
  Bike,
  Bookmark,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  MoreHorizontal,
  SlidersHorizontal,
  Sparkles,
  ChevronUp,
  Coffee,
  FileText,
  ExternalLink,
  Footprints,
  Landmark,
  List,
  Map as MapIcon,
  MapPin,
  Navigation,
  Pencil,
  Plus,
  Bus,
  Plane,
  Route,
  TrainFront,
  Search,
  Share2,
  ShoppingBag,
  Trash2,
  TramFront,
  CalendarPlus,
  Printer,
  ClipboardPaste,
  Wallet,
  Utensils,
  ShieldCheck,
  Users,
  X,
  SquarePen,
} from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  saveTransitPlan as persistSaveTransitPlan,
  removeTransitPlan as persistRemoveTransitPlan,
  addDayNote as persistAddDayNote,
  addFlight as persistAddFlight,
  addHotelStay as persistAddHotelStay,
  saveHotelBudget as persistSaveHotelBudget,
  selectHotelStay as persistSelectHotelStay,
  addExpense as persistAddExpense,
  addPlace as persistPlace,
  chooseDayStop as persistChooseDayStop,
  reorderDayPlaces as persistReorderDayPlaces,
  removeDayNote as persistRemoveDayNote,
  removeFlight as persistRemoveFlight,
  removeHotelStay as persistRemoveHotelStay,
  removePlace as persistRemovePlace,
  updateDayNote as persistUpdateDayNote,
  updateFlight as persistUpdateFlight,
  updateHotelStay as persistUpdateHotelStay,
  updatePlace as persistUpdatePlace,
  updatePlaceDetails as persistUpdatePlaceDetails,
  updateAgendaBrief as persistAgendaBrief,
} from "@/app/trips/actions";
import { unwrap } from "@/lib/action-result";
import { AddPlaceDialog } from "@/components/trip/add-place-dialog";
import { BoardWelcome } from "@/components/trip/board-welcome";
import { AgendaPanel } from "@/components/trip/agenda-panel";
import { TripAssistant, type ApplyResult } from "@/components/trip/trip-assistant";
import { AGENDA_MAX_LENGTH } from "@/lib/agenda";
import { TransitEditor, TransitRideCard, transitLegs, type TransitDraft } from "@/components/trip/day-transit-planner";
import { buildMapLegs, pickRideOption, type StreetRoute } from "@/lib/map-legs";
import { markFeatureSeen } from "@/lib/new-features";
import type { TransitOptionsResult, TransitPathSegment } from "@/lib/transit-routes";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EditPlaceDialog, type PlaceEditDraft } from "@/components/trip/edit-place-dialog";
import { DayWeather, PlaceHours } from "@/components/trip/day-context";
import { FlightArcMap, validFlightArcs } from "@/components/trip/flight-arc-map";
import { FlightPlanDialog, JourneyIcon, journeyModeOf, type FlightDraft } from "@/components/trip/flight-plan-dialog";
import { FinancePanel } from "@/components/trip/finance-panel";
import { HotelStayDialog, type HotelStayDraft } from "@/components/trip/hotel-stay-dialog";
import { HotelQuoteDialog, type HotelQuoteDraft } from "@/components/trip/hotel-quote-dialog";
import { HotelsPanel } from "@/components/trip/hotels-panel";
import { ImportBookingDialog } from "@/components/trip/import-booking-dialog";
import { ActivityBanner, ActivityMenu, useTripActivity } from "@/components/trip/trip-activity";
import { CalendarDialog } from "@/components/trip/calendar-dialog";
import { ClaudeDialog } from "@/components/trip/claude-dialog";
import { InviteDialog } from "@/components/trip/invite-dialog";
import { GroupDialog } from "@/components/trip/group-dialog";
import { TripDraftsDialog } from "@/components/trip/trip-drafts-dialog";
import { NewBadge } from "@/components/trip/new-badge";
import { TripGuardDialog } from "@/components/trip/tripguard-dialog";
import type { TripDraft } from "@/lib/connect/drafts";
import { openIncidents } from "@/lib/tripguard/view";
import { ChoiceVoteButton, ChoiceVotesProvider } from "@/components/trip/choice-votes";
import { saveBookingDetails as persistBookingDetails, toggleChoiceVote as persistToggleChoiceVote } from "@/app/trips/group-actions";
import { bookingKey, type BookingDetailsMap, type BookingExtras } from "@/lib/booking-details";
import { leadingOption, toggleVoteIn, type ChoiceVotes } from "@/lib/votes";
import { budgetBreakdown } from "@/lib/agent/group-checks";
import { EMPTY_PREFERENCES } from "@/lib/preferences";
import { PlaceTile } from "@/components/trip/place-tile";
import { TripLogisticsDialog, type TripDetails } from "@/components/trip/trip-logistics-dialog";
import { TripMap } from "@/components/trip/trip-map";
import { buildAppleMapsUrl, buildGoogleMapsPlaceUrl, buildGoogleMapsUrl } from "@/lib/navigation";
import { includedStopsOnDay, isIncludedStop, placesOnDay, routeStopsForPlaces } from "@/lib/day-plan";
import type { MapSuggestion } from "@/lib/assistant/suggestions";
import type { AssistantPick, ProposedChanges } from "@/lib/assistant/tools";
import { resolvePersistedPlaceIds } from "@/lib/place-persistence";
import { hotelOnDay, isSelectedStay, selectStay, shortlistStay } from "@/lib/hotels";
import { PLACE_CATEGORIES, categoryClass, isPersistedTripId, type CityStop, type DayNote, type Flight, type HotelStay, type JourneyMode, type Place, type PlaceCategory, type RouteStop, type TravelMode, type TransitPlan, type Trip, type TripExpense, type TripFinances, type TripViewer } from "@/lib/types";

type RouteStats = { durationSeconds: number; distanceMeters: number; geometry?: { coordinates?: [number, number][] }; waypoints?: [number, number][]; legSeconds?: number[] };
type MobileView = "list" | "map";
type SaveState = "idle" | "saving" | "saved" | "error";
type WorkspaceMode = "saved" | "day" | "hotels" | "agenda" | "money";

const categoryIcons = {
  Eat: Utensils,
  Drink: Coffee,
  See: Landmark,
  Shop: ShoppingBag,
  Stay: BedDouble,
  Transit: TramFront,
  Other: MapPin,
} satisfies Record<PlaceCategory, typeof MapPin>;

function isUuid(value?: string | null) {
  return Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value));
}

function addIsoDays(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function tripDates(startDate: string, endDate: string) {
  if (!startDate || !endDate) return [];
  const dates: string[] = [];
  for (let date = startDate; date <= endDate && dates.length < 45; date = addIsoDays(date, 1)) {
    dates.push(date);
  }
  return dates;
}

function formatDayHeading(iso: string) {
  const date = new Date(`${iso}T00:00:00.000Z`);
  return {
    day: date.toLocaleDateString("en", { weekday: "long", timeZone: "UTC" }),
    date: date.toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" }),
  };
}

function placeMatchesQuery(place: Place, query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [place.name, place.address, place.neighborhood, place.note, place.category, place.addedBy]
    .join("\n")
    .toLowerCase()
    .includes(needle);
}

const NO_DRAFTS: TripDraft[] = [];

export function TripWorkspace({
  trip,
  mapToken,
  viewer,
  openGroup = false,
  openTripGuard = false,
  drafts = NO_DRAFTS,
  openDrafts = false,
}: {
  trip: Trip;
  mapToken?: string;
  viewer?: TripViewer;
  /** Opens the group panel on arrival, e.g. right after someone accepts an invite. */
  openGroup?: boolean;
  /** Opened from a TripGuard email or notification. */
  openTripGuard?: boolean;
  /** Drafts from connected apps waiting for someone to review. */
  drafts?: TripDraft[];
  openDrafts?: boolean;
}) {
  const router = useRouter();
  const [places, setPlaces] = useState(trip.places);
  // City stops still exist in the data (the assistant and hotel dates use them),
  // but the workspace treats every place as part of one global trip.
  const cities = trip.cities;
  const [dayNotes, setDayNotes] = useState(trip.dayNotes);
  const [flights, setFlights] = useState(trip.flights);
  const [hotels, setHotels] = useState(trip.hotels);
  const [hotelBudgetCents, setHotelBudgetCents] = useState(trip.hotelBudgetCents ?? null);
  const [transitPlans, setTransitPlans] = useState(trip.transitPlans ?? []);
  // Money and Agenda edit their own copies; these keep the latest so switching tabs
  // doesn't lose edits, and the assistant can add to them. `panelVersion` remounts
  // a panel after the assistant changes its data underneath it.
  const [finances, setFinances] = useState<TripFinances | undefined>(trip.finances);
  const [agendaBrief, setAgendaBrief] = useState(trip.agenda.brief);
  const [panelVersion, setPanelVersion] = useState(0);
  const [details, setDetails] = useState<TripDetails>({
    title: trip.title,
    destination: trip.destination,
    country: trip.country,
    dateLabel: trip.dateLabel,
    startDate: trip.startDate,
    endDate: trip.endDate,
  });
  const [selectedId, setSelectedId] = useState(trip.places[0]?.id ?? "");
  const [placeToReveal, setPlaceToReveal] = useState<{ id: string } | null>(null);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>(trip.startDate ? "day" : "saved");
  const [activeDate, setActiveDate] = useState<string | null>(trip.startDate || null);
  const [filter, setFilter] = useState<PlaceCategory | "All">("All");
  const [placeQuery, setPlaceQuery] = useState("");
  const [mobileView, setMobileView] = useState<MobileView>("list");
  const [addOpen, setAddOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const closeAssistant = useCallback(() => setAssistantOpen(false), []);
  const assistantAdds = useRef(0);
  const [assistantSuggestions, setAssistantSuggestions] = useState<MapSuggestion[]>([]);
  const [focusedSuggestionId, setFocusedSuggestionId] = useState<string | null>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const splitHandleRef = useRef<HTMLDivElement>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [claudeOpen, setClaudeOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const openClaude = () => { markFeatureSeen("claude"); setClaudeOpen(true); };
  const openCalendar = () => { markFeatureSeen("calendar"); setCalendarOpen(true); };
  const [groupOpen, setGroupOpen] = useState(openGroup);
  const [guardOpen, setGuardOpen] = useState(openTripGuard);
  const [waitingDrafts, setWaitingDrafts] = useState(drafts);
  // The drafts on show are fixed while the dialog is open, so one that was just applied doesn't vanish.
  const [reviewing, setReviewing] = useState<TripDraft[] | null>(openDrafts && drafts.length ? drafts : null);
  const guardAlerts = openIncidents(trip.tripguard);
  const [choiceVotes, setChoiceVotes] = useState<ChoiceVotes>(trip.choiceVotes ?? {});
  const [bookingDetails, setBookingDetails] = useState<BookingDetailsMap>(trip.bookingDetails ?? {});

  /** Saves what an import learned about a booking once the booking has its real id. Best effort. */
  async function saveImportedDetails(kind: "journey" | "hotel", refId: string, extras?: BookingExtras) {
    if (!extras?.confirmationCode) return;
    try {
      const { details } = await unwrap(persistBookingDetails({ tripId: trip.id, kind, refId, confirmationCode: extras.confirmationCode, source: extras.source }));
      setBookingDetails((current) => ({ ...current, [bookingKey(kind, refId)]: details }));
    } catch (error) {
      console.warn("Couldn't save the booking's confirmation code", error);
    }
  }
  const [logisticsOpen, setLogisticsOpen] = useState(false);
  const [placeEditor, setPlaceEditor] = useState<Place | null>(null);
  const [flightEditor, setFlightEditor] = useState<{ mode: JourneyMode; flight: Flight | null } | null>(null);
  const [hotelEditor, setHotelEditor] = useState<HotelStay | "new" | null>(null);
  const [hotelQuoteEditor, setHotelQuoteEditor] = useState<HotelStay | "new" | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [routeMode, setRouteMode] = useState<TravelMode | null>(null);
  const [routeStats, setRouteStats] = useState<{ mode: TravelMode; stops: RouteStop[]; stats: RouteStats } | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveNotice, setSaveNotice] = useState("");
  const navDialogRef = useRef<HTMLElement>(null);
  const persistChain = useRef(Promise.resolve());
  const persistedIds = useRef(new Map<string, string>());
  const localNoteCounter = useRef(0);
  const localFlightCounter = useRef(0);
  const localHotelCounter = useRef(0);
  const persistable = isPersistedTripId(trip.id);
  // Deleting is owner-only. The server enforces it; this keeps editors from
  // seeing a button that would only ever fail for them.
  const viewerIsOwner = trip.collaborators.some(
    (person) => person.id === viewer?.id && person.role === "owner",
  );

  function enqueuePersist(work: () => Promise<void>) {
    setSaveNotice("");
    setSaveState("saving");
    persistChain.current = persistChain.current
      .then(work)
      .then(() => setSaveState("saved"))
      .catch((error) => {
        if (error instanceof Error && error.message) setSaveNotice(error.message);
        setSaveState("error");
      });
  }

  const itineraryDates = useMemo(() => tripDates(details.startDate, details.endDate), [details.startDate, details.endDate]);
  const planDates = useMemo(
    () => Array.from(new Set([
      ...itineraryDates,
      ...flights.flatMap((flight) => [flight.plannedDate, flight.arrivalDate]),
      ...hotels.flatMap((hotel) => [hotel.startDate, hotel.endDate]),
      ...places.flatMap((place) => place.plannedDate ? [place.plannedDate] : []),
    ])).sort(),
    [flights, hotels, itineraryDates, places],
  );
  const hasUnplannedPlaces = places.some((place) => !place.plannedDate);
  const currentPlanDate = activeDate && planDates.includes(activeDate) ? activeDate
    : activeDate || !hasUnplannedPlaces ? planDates[0] ?? null : null;
  const visiblePlaces = useMemo(
    () => places.filter((place) =>
      (filter === "All" || place.category === filter) && placeMatchesQuery(place, placeQuery),
    ),
    [places, filter, placeQuery],
  );
  const activeHotel = useMemo(() => workspaceMode === "day" && currentPlanDate
    ? hotelOnDay(hotels, currentPlanDate)
    : null, [currentPlanDate, hotels, workspaceMode]);
  const plannedHotels = useMemo(() => hotels.filter(isSelectedStay), [hotels]);
  const mapHotels = useMemo(() => workspaceMode === "day" ? (activeHotel ? [activeHotel] : []) : plannedHotels, [activeHotel, plannedHotels, workspaceMode]);
  const mapPlaces = useMemo(() => {
    const scoped = places.filter((place) => placeMatchesQuery(place, placeQuery));
    if (workspaceMode !== "day" || placeQuery.trim()) return scoped;
    return currentPlanDate ? placesOnDay(scoped, currentPlanDate) : scoped.filter((place) => !place.plannedDate);
  }, [currentPlanDate, places, placeQuery, workspaceMode]);
  const dayRoutePlaces = useMemo(() => currentPlanDate ? includedStopsOnDay(places, currentPlanDate) : [], [currentPlanDate, places]);
  const includedRoutePlaces = useMemo(() => workspaceMode === "day" ? dayRoutePlaces : mapPlaces.filter(isIncludedStop), [dayRoutePlaces, mapPlaces, workspaceMode]);
  const routeStops = useMemo(() => routeStopsForPlaces(includedRoutePlaces, activeHotel), [activeHotel, includedRoutePlaces]);
  const routeNumbers = useMemo(() => new Map(includedRoutePlaces.map((place, index) => [place.id, index + 1])), [includedRoutePlaces]);
  const routeCoordinates = useMemo(() => routeStops.map((stop) => stop.coordinates), [routeStops]);
  const routeAvailable = routeStops.length >= 2;
  const savedPlaceIds = useMemo(() => new Set(places.map((place) => place.fsqPlaceId)), [places]);
  // Picks leave the map once they're in the trip; they come back as a normal pin.
  const mapSuggestions = useMemo(
    () => assistantSuggestions.filter((suggestion) => !savedPlaceIds.has(suggestion.fsqPlaceId)),
    [assistantSuggestions, savedPlaceIds],
  );
  const updateSuggestions = useCallback((next: MapSuggestion[]) => {
    setAssistantSuggestions(next);
    setFocusedSuggestionId((current) => (current && next.some((item) => item.fsqPlaceId === current) ? current : null));
  }, []);

  useEffect(() => {
    const stored = readMapSplit();
    if (stored !== null) applyMapSplit(workspaceRef.current, splitHandleRef.current, stored);
  }, []);

  const revealPlace = useCallback((id: string) => {
    const place = places.find((item) => item.id === id);
    if (!place) return;
    setSelectedId(id);
    setWorkspaceMode((current) => current === "day" ? current : "saved");
    setFilter((current) => current === place.category ? current : "All");
    setMobileView("list");
    setPlaceToReveal({ id });
  }, [places]);

  const selectMapPlace = useCallback((id: string) => {
    if (window.matchMedia("(min-width: 1100px)").matches) revealPlace(id);
    else setSelectedId(id);
  }, [revealPlace]);

  useEffect(() => {
    if (!placeToReveal) return;
    const row = document.getElementById(`place-${placeToReveal.id}`);
    if (!row) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ behavior: reducedMotion ? "instant" : "smooth", block: "center" });
  }, [placeToReveal]);

  useEffect(() => {
    if (!routeMode || routeStops.length < 2) {
      return;
    }
    const controller = new AbortController();
    fetch("/api/routes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ coordinates: routeStops.map((stop) => stop.coordinates), mode: routeMode }),
      signal: controller.signal,
    })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("Route unavailable")))
      .then((stats: RouteStats) => {
        if (!controller.signal.aborted) setRouteStats({ mode: routeMode, stops: routeStops, stats });
      })
      .catch(() => {
        if (!controller.signal.aborted) setRouteStats(null);
      });
    return () => controller.abort();
  }, [routeMode, routeStops]);

  // Saved rides on the shown day, and the path each one takes (fetched live, kept only in memory).
  const dayRides = useMemo(() => workspaceMode === "day" && currentPlanDate ? transitPlans.filter((plan) => plan.plannedDate === currentPlanDate) : [], [currentPlanDate, transitPlans, workspaceMode]);
  const [ridePaths, setRidePaths] = useState<ReadonlyMap<string, TransitPathSegment[]>>(() => new Map());
  const ridePathRequests = useRef(new Map<string, Promise<TransitPathSegment[] | null>>());
  useEffect(() => {
    // Bounded: only the shown day's rides that sit between two consecutive stops, at most eight.
    const rides = transitLegs(routeStops, dayRides).flatMap((gap) => gap.direct && !gap.direct.note.includes("Fernbus timetable") ? [gap.direct] : []).slice(0, 8);
    if (!rides.length) return;
    let active = true;
    for (const plan of rides) {
      const key = [plan.id, plan.from.coordinates.join(","), plan.to.coordinates.join(","), plan.plannedDate, plan.departureTime, plan.note].join("|");
      let request = ridePathRequests.current.get(key);
      if (!request) {
        request = fetch("/api/routes/transit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ from: plan.from.coordinates, to: plan.to.coordinates, date: plan.plannedDate, departureTime: plan.departureTime }),
        })
          .then((response) => response.ok ? response.json() as Promise<TransitOptionsResult> : null)
          .then((result) => (result ? pickRideOption(result.options, plan)?.path : null) ?? null)
          .catch(() => null);
        ridePathRequests.current.set(key, request);
      }
      request.then((path) => {
        if (active && path?.length) setRidePaths((current) => current.get(plan.id) === path ? current : new Map(current).set(plan.id, path));
      });
    }
    return () => { active = false; };
  }, [dayRides, routeStops]);

  useEffect(() => {
    if (saveState !== "saving") return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveState]);

  useEffect(() => {
    if (!navOpen) return;
    navDialogRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNavOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [navOpen]);

  function addPlace(place: Place, current: Place[] = places) {
    const cityId = null;
    const plannedDate = place.plannedDate ?? null;
    const alreadyOnDay = current.some((item) => item.fsqPlaceId === place.fsqPlaceId && (item.plannedDate ?? null) === plannedDate);
    if (alreadyOnDay) {
      setSaveState("error");
      setSaveNotice(plannedDate ? "That place is already on this day." : "That place is already saved without a day.");
      return null;
    }
    const daySortOrder = plannedDate
      ? current.filter((item) => item.plannedDate === plannedDate).length
      : 0;
    const next = { ...place, cityId, plannedDate, daySortOrder, addedBy: viewer?.name || place.addedBy, saved: true };
    setPlaces((current) => [...current, next]);
    setSelectedId(next.id);
    setFilter("All");
    setMobileView("list");
    if (persistable) enqueuePlaceSave(next);
    return next;
  }

  function enqueuePlaceSave(next: Place) {
    enqueuePersist(async () => {
      try {
        const saved = await unwrap(persistPlace({
          tripId: trip.id,
          cityId: "",
          fsqPlaceId: next.fsqPlaceId,
          name: next.name,
          address: next.address,
          neighborhood: next.neighborhood,
          longitude: next.coordinates[0],
          latitude: next.coordinates[1],
          category: next.category,
          note: next.note,
          sourceUrl: next.sourceUrl ?? "",
          saved: true,
          plannedDate: next.plannedDate ?? "",
          daySortOrder: next.daySortOrder ?? 0,
        }));
        if (!("id" in saved) || !saved.id) return;
        persistedIds.current.set(next.id, saved.id);
        setPlaces((current) => current.map((item) => (item.id === next.id ? { ...item, id: saved.id } : item)));
        setSelectedId((current) => (current === next.id ? saved.id : current));
      } catch (error) {
        setPlaces((current) => current.filter((item) => item.id !== next.id));
        if (error instanceof Error && error.message) setSaveNotice(error.message);
        throw error;
      }
    });
  }

  function showSuggestionOnMap(suggestion: MapSuggestion) {
    setFocusedSuggestionId(suggestion.fsqPlaceId);
    setMobileView("map");
    // On a phone the assistant sheet covers the map, so step out of the way.
    if (!window.matchMedia("(min-width: 1100px)").matches) setAssistantOpen(false);
  }

  function addSuggestionFromMap(suggestion: MapSuggestion) {
    addAssistantPick(suggestion);
    setFocusedSuggestionId(null);
    setMobileView("map");
  }

  /** Writes a draft the user reviewed in the assistant into the day plan, agenda and money. */
  async function applyAssistantChanges(changes: ProposedChanges): Promise<ApplyResult> {
    const failed: string[] = [];
    let applied = 0;

    let snapshot = places;
    for (const pick of changes.places) {
      const duplicate = snapshot.some((item) => item.fsqPlaceId === pick.fsqPlaceId && (item.plannedDate ?? null) === (pick.plannedDate ?? null));
      if (duplicate) continue;
      assistantAdds.current += 1;
      const next = addPlace({
        id: `local-assistant-${assistantAdds.current}`,
        fsqPlaceId: pick.fsqPlaceId,
        name: pick.name,
        address: pick.address,
        neighborhood: pick.neighborhood,
        coordinates: pick.coordinates,
        category: pick.category,
        note: pick.note,
        saved: true,
        plannedDate: pick.plannedDate,
        daySortOrder: 0,
        addedBy: viewer?.name ?? "",
      }, snapshot);
      if (next) {
        snapshot = [...snapshot, next];
        applied += 1;
      } else {
        failed.push(pick.name);
      }
    }

    const notesPerDay = new Map<string, number>();
    for (const item of changes.dayNotes) {
      const offset = notesPerDay.get(item.day) ?? 0;
      addNote(item.day, item.note, offset);
      notesPerDay.set(item.day, offset + 1);
      applied += 1;
    }

    if (changes.agenda) {
      const next = [agendaBrief.trimEnd(), changes.agenda].filter(Boolean).join("\n\n");
      if (next.length > AGENDA_MAX_LENGTH) {
        failed.push("agenda (it would be too long)");
      } else {
        try {
          if (persistable) await unwrap(persistAgendaBrief({ tripId: trip.id, brief: next }));
          setAgendaBrief(next);
          applied += 1;
        } catch {
          failed.push("agenda");
        }
      }
    }

    if (changes.expenses.length) {
      const tripCurrency = finances?.currency ?? "USD";
      const people = finances?.people.length ? finances.people : moneyPeople;
      const match = (name?: string | null) => name ? people.find((person) => person.toLowerCase() === name.toLowerCase()) ?? people.find((person) => person.toLowerCase().split(" ")[0] === name.toLowerCase().split(" ")[0]) : undefined;
      const added: TripExpense[] = [];
      for (const item of changes.expenses) {
        const currency = item.currency && item.currency !== tripCurrency ? item.currency : null;
        let rate = 1;
        if (currency) {
          const body = await fetch(`/api/fx?from=${currency}&to=${tripCurrency}`).then((response) => response.json() as Promise<{ rate?: number }>).catch(() => null);
          if (!body?.rate) {
            failed.push(`${item.title} (no ${currency} rate)`);
            continue;
          }
          rate = body.rate;
        }
        const fields = {
          title: item.title.slice(0, 80),
          amountCents: item.amountCents,
          paidBy: match(item.paidBy) ?? match(viewer?.name) ?? people[0],
          split: { mode: "equal" as const, people },
          spentOn: item.day,
          kind: "expense" as const,
          currency,
          rate,
        };
        try {
          const saved = persistable ? await unwrap(persistAddExpense({ tripId: trip.id, ...fields, spentOn: fields.spentOn ?? "" })) : { id: `local-expense-${crypto.randomUUID()}` };
          added.push({ id: saved.id, ...fields });
          applied += 1;
        } catch {
          failed.push(item.title);
        }
      }
      if (added.length) {
        setFinances((current) => ({
          currency: tripCurrency,
          people: current?.people.length ? current.people : people,
          expenses: [...(current?.expenses ?? []), ...added],
        }));
      }
    }

    // Money and Agenda read their data on mount, so remount them with what was just added.
    if (changes.agenda || changes.expenses.length) setPanelVersion((version) => version + 1);
    return { applied, failed };
  }

  function addAssistantPick(pick: AssistantPick, current: Place[] = places) {
    const day = pick.plannedDate;
    return addPlace({
      id: `local-assistant-${(assistantAdds.current += 1)}`,
      fsqPlaceId: pick.fsqPlaceId,
      name: pick.name,
      address: pick.address,
      neighborhood: pick.neighborhood,
      coordinates: pick.coordinates,
      category: pick.category,
      note: "",
      saved: true,
      plannedDate: day,
      daySortOrder: 0,
      addedBy: viewer?.name ?? "",
    }, current);
  }

  function addAssistantPicks(picks: AssistantPick[]) {
    // Thread the list through so picks on the same day get their own sort order.
    let current = places;
    for (const pick of picks) {
      const next = addAssistantPick(pick, current);
      if (next) current = [...current, next];
    }
  }

  function savePlaceEdit(id: string, draft: PlaceEditDraft) {
    const previous = places.find((item) => item.id === id);
    if (!previous) return;
    const plannedDate = draft.plannedDate ?? null;
    const cityId = previous.cityId ?? null;
    const alreadyOnDay = places.some((item) => item.id !== id && item.fsqPlaceId === previous.fsqPlaceId && (item.plannedDate ?? null) === plannedDate);
    if (alreadyOnDay) {
      setSaveState("error");
      setSaveNotice(plannedDate ? "That place is already on this day." : "That place is already saved without a day.");
      return;
    }
    const daySortOrder = plannedDate
      ? plannedDate === previous.plannedDate
        ? previous.daySortOrder ?? 0
        : places.filter((place) => place.plannedDate === plannedDate && place.id !== id).length
      : 0;
    const next: Place = {
      ...previous,
      ...draft,
      sourceUrl: draft.sourceUrl || undefined,
      cityId,
      plannedDate,
      daySortOrder,
      dayChoiceSelected: Boolean(previous.dayChoiceSelected && plannedDate === previous.plannedDate
        && draft.dayChoiceGroup && draft.dayChoiceGroup === previous.dayChoiceGroup),
    };
    setPlaces((current) => current.map((item) => (item.id === id ? next : item)));
    setSelectedId(id);
    if (!persistable) return;
    enqueuePersist(async () => {
      try {
        const placeId = persistedIds.current.get(id) ?? id;
        if (placeId.startsWith("local-")) return;
        await unwrap(persistUpdatePlaceDetails({
          tripId: trip.id,
          placeId,
          cityId: isUuid(cityId) ? cityId : "",
          name: next.name,
          address: next.address,
          neighborhood: next.neighborhood,
          category: next.category,
          note: next.note,
          sourceUrl: next.sourceUrl ?? "",
          plannedDate: next.plannedDate ?? "",
          daySortOrder,
          dayStopType: next.dayStopType,
          dayChoiceGroup: next.dayChoiceGroup ?? "",
        }));
      } catch (error) {
        setPlaces((current) => current.map((item) => (item.id === id ? previous : item)));
        if (error instanceof Error && error.message) setSaveNotice(error.message);
        throw error;
      }
    });
  }

  function chooseDayStop(place: Place) {
    const { plannedDate, dayChoiceGroup } = place;
    if (!plannedDate || !dayChoiceGroup || place.dayStopType !== "pick-one") return;
    const selected = !place.dayChoiceSelected;
    const applyChoice = () => setPlaces((current) => current.map((item) => {
      if (item.plannedDate !== plannedDate || item.dayChoiceGroup !== dayChoiceGroup) return item;
      if (item.id === place.id) return { ...item, dayChoiceSelected: selected };
      return selected && item.dayChoiceSelected ? { ...item, dayChoiceSelected: false } : item;
    }));
    if (!persistable) {
      applyChoice();
      return;
    }
    enqueuePersist(async () => {
      await unwrap(persistChooseDayStop({
        tripId: trip.id,
        placeId: persistedIds.current.get(place.id) ?? place.id,
        plannedDate,
        dayChoiceGroup,
        selected,
      }));
      applyChoice();
    });
  }

  function toggleVote(placeId: string) {
    if (!viewer) return;
    const serverId = persistedIds.current.get(placeId) ?? placeId;
    const voter = { userId: viewer.id, name: viewer.name || "You" };
    setChoiceVotes((current) => toggleVoteIn(current, placeId, voter));
    void unwrap(persistToggleChoiceVote({ tripId: trip.id, placeId: serverId })).catch((reason: unknown) => {
      // Put the vote back the way it was and say why.
      setChoiceVotes((current) => toggleVoteIn(current, placeId, voter));
      setSaveState("error");
      setSaveNotice(reason instanceof Error ? reason.message : "Couldn’t save your vote.");
    });
  }

  const choiceLeaders = useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const place of places) {
      if (place.dayStopType !== "pick-one" || !place.plannedDate || !place.dayChoiceGroup) continue;
      const key = `${place.plannedDate}:${place.dayChoiceGroup}`;
      groups.set(key, [...(groups.get(key) ?? []), place.id]);
    }
    const leaders = new Set<string>();
    for (const ids of groups.values()) {
      const leader = leadingOption(choiceVotes, ids);
      if (leader) leaders.add(leader);
    }
    return leaders;
  }, [places, choiceVotes]);

  function reorderDay(plannedDate: string, placeIds: string[]) {
    const previous = places;
    const order = new Map(placeIds.map((id, index) => [id, index]));
    setPlaces((current) => current.map((place) => (
      place.plannedDate === plannedDate && order.has(place.id)
        ? { ...place, daySortOrder: order.get(place.id) ?? place.daySortOrder }
        : place
    )));
    if (!persistable) return;
    enqueuePersist(async () => {
      try {
        await unwrap(persistReorderDayPlaces({
          tripId: trip.id,
          plannedDate,
          placeIds: resolvePersistedPlaceIds(placeIds, persistedIds.current),
        }));
      } catch (error) {
        setPlaces(previous);
        if (error instanceof Error && error.message) setSaveNotice(error.message);
        throw error;
      }
    });
  }

  function toggleSaved(id: string) {
    const place = places.find((item) => item.id === id);
    const nextSaved = !place?.saved;
    setPlaces((current) => current.map((item) => (item.id === id ? { ...item, saved: !item.saved } : item)));
    if (!persistable || !place) return;
    enqueuePersist(async () => {
      try {
        const placeId = persistedIds.current.get(id) ?? id;
        if (placeId.startsWith("local-")) return;
        await unwrap(persistUpdatePlace({ tripId: trip.id, placeId, saved: nextSaved }));
      } catch (error) {
        setPlaces((current) => current.map((item) => (item.id === id ? { ...item, saved: place.saved } : item)));
        throw error;
      }
    });
  }

  function removePlace(id: string) {
    const removed = places.find((place) => place.id === id);
    setPlaces((current) => {
      const next = current.filter((place) => place.id !== id);
      if (selectedId === id) setSelectedId(next[0]?.id ?? "");
      return next;
    });
    if (!persistable) return;
    enqueuePersist(async () => {
      try {
        const placeId = persistedIds.current.get(id) ?? id;
        if (placeId.startsWith("local-")) return;
        await unwrap(persistRemovePlace({ tripId: trip.id, placeId }));
      } catch (error) {
        if (removed) setPlaces((current) => (current.some((place) => place.id === removed.id) ? current : [...current, removed]));
        throw error;
      }
    });
  }

  function addNote(plannedDate: string, note: string, extraOffset = 0) {
    localNoteCounter.current += 1;
    const localId = `local-note-${localNoteCounter.current}`;
    const next: DayNote = {
      id: localId,
      cityId: null,
      plannedDate,
      note,
      sortOrder: dayNotes.filter((item) => item.plannedDate === plannedDate).length + extraOffset,
      addedBy: viewer?.name || "Traveller",
    };
    setDayNotes((current) => [...current, next]);
    if (!persistable) return;
    enqueuePersist(async () => {
      try {
        const saved = await unwrap(persistAddDayNote({
          tripId: trip.id,
          cityId: isUuid(next.cityId) ? next.cityId : "",
          plannedDate,
          note,
        }));
        if (!("id" in saved) || !saved.id) return;
        setDayNotes((current) => current.map((item) => (item.id === localId ? { ...item, id: saved.id } : item)));
      } catch (error) {
        setDayNotes((current) => current.filter((item) => item.id !== localId));
        throw error;
      }
    });
  }

  function updateNote(noteId: string, note: string) {
    const previous = dayNotes.find((item) => item.id === noteId);
    if (!previous) return;
    const next = { ...previous, note };
    setDayNotes((current) => current.map((item) => (item.id === noteId ? next : item)));
    if (!persistable || noteId.startsWith("local-")) return;
    enqueuePersist(async () => {
      try {
        await unwrap(persistUpdateDayNote({
          tripId: trip.id,
          noteId,
          cityId: isUuid(next.cityId) ? next.cityId : "",
          plannedDate: next.plannedDate,
          note: next.note,
        }));
      } catch (error) {
        setDayNotes((current) => current.map((item) => (item.id === noteId ? previous : item)));
        throw error;
      }
    });
  }

  function removeNote(noteId: string) {
    const previous = dayNotes.find((item) => item.id === noteId);
    setDayNotes((current) => current.filter((item) => item.id !== noteId));
    if (!persistable || noteId.startsWith("local-")) return;
    enqueuePersist(async () => {
      try {
        await unwrap(persistRemoveDayNote({ tripId: trip.id, noteId }));
      } catch (error) {
        if (previous) setDayNotes((current) => [...current, previous]);
        throw error;
      }
    });
  }

  function saveFlight(draft: FlightDraft, extras?: BookingExtras) {
    const existing = flightEditor?.flight ?? null;
    const previous = flights;
    if (existing) {
      const next = { ...existing, ...draft };
      setFlights((current) => current.map((flight) => flight.id === existing.id ? next : flight));
      if (!persistable || existing.id.startsWith("local-")) return;
      enqueuePersist(async () => {
        try {
          await unwrap(persistUpdateFlight({ tripId: trip.id, flightId: existing.id, ...draft }));
        } catch (error) {
          setFlights(previous);
          throw error;
        }
      });
      return;
    }
    localFlightCounter.current += 1;
    const next: Flight = { id: `local-flight-${localFlightCounter.current}`, ...draft };
    setFlights((current) => [...current, next]);
    if (!persistable) return;
    enqueuePersist(async () => {
      try {
        const saved = await unwrap(persistAddFlight({ tripId: trip.id, ...draft }));
        if (!("id" in saved) || !saved.id) return;
        setFlights((current) => current.map((flight) => flight.id === next.id ? { ...flight, id: saved.id } : flight));
        await saveImportedDetails("journey", saved.id, extras);
      } catch (error) {
        setFlights((current) => current.filter((flight) => flight.id !== next.id));
        throw error;
      }
    });
  }

  function removeFlight(id: string) {
    const previous = flights;
    setFlights((current) => current.filter((flight) => flight.id !== id));
    if (!persistable || id.startsWith("local-")) return;
    enqueuePersist(async () => {
      try {
        await unwrap(persistRemoveFlight({ tripId: trip.id, flightId: id }));
      } catch (error) {
        setFlights(previous);
        throw error;
      }
    });
  }

  function hotelPayload(draft: HotelStayDraft | HotelQuoteDraft) {
    return {
      tripId: trip.id,
      cityId: isUuid(draft.cityId) ? draft.cityId : "",
      name: draft.name,
      address: draft.address,
      longitude: draft.coordinates[0],
      latitude: draft.coordinates[1],
      startDate: draft.startDate,
      endDate: draft.endDate,
      status: draft.status,
      roomType: draft.roomType,
      guestCount: draft.guestCount,
      rating: draft.rating,
      reviewCount: draft.reviewCount,
      priceCents: draft.priceCents,
      currency: draft.currency,
      priceIncludesTaxes: draft.priceIncludesTaxes,
      cancellationDeadline: draft.cancellationDeadline,
      timezone: draft.timezone,
      refundable: draft.refundable,
      sourceUrl: draft.sourceUrl,
      creditCents: draft.creditCents,
    };
  }

  function saveHotel(draft: HotelStayDraft | HotelQuoteDraft, editor: HotelStay | "new" | null = hotelEditor, extras?: BookingExtras) {
    const existing = editor && editor !== "new" ? editor : null;
    const previous = hotels;
    if (existing) {
      const next = { ...existing, ...draft };
      setHotels((current) => current.map((hotel) => hotel.id === existing.id ? next : hotel));
      if (!persistable || existing.id.startsWith("local-")) return;
      enqueuePersist(async () => {
        try {
          await unwrap(persistUpdateHotelStay({ ...hotelPayload({ ...existing, ...draft }), hotelId: existing.id }));
        } catch (error) { setHotels(previous); throw error; }
      });
      return;
    }
    localHotelCounter.current += 1;
    const next: HotelStay = { id: `local-hotel-${localHotelCounter.current}`, status: draft.status ?? "planned", ...draft };
    setHotels((current) => [...current, next]);
    if (!persistable) return;
    enqueuePersist(async () => {
      try {
        const saved = await unwrap(persistAddHotelStay(hotelPayload(next)));
        if (!("id" in saved) || !saved.id) return;
        setHotels((current) => current.map((hotel) => hotel.id === next.id ? { ...hotel, id: saved.id } : hotel));
        await saveImportedDetails("hotel", saved.id, extras);
      } catch (error) { setHotels((current) => current.filter((hotel) => hotel.id !== next.id)); throw error; }
    });
  }

  function chooseHotel(stay: HotelStay, selected: boolean) {
    const previous = hotels;
    setHotels((current) => selected ? selectStay(current, stay.id) : shortlistStay(current, stay.id));
    if (!persistable || stay.id.startsWith("local-")) return;
    enqueuePersist(async () => {
      try {
        await unwrap(persistSelectHotelStay({ tripId: trip.id, hotelId: stay.id, selected }));
      } catch (error) { setHotels(previous); throw error; }
    });
  }

  function saveHotelBudget(cents: number | null) {
    const previous = hotelBudgetCents;
    setHotelBudgetCents(cents);
    if (!persistable) return;
    enqueuePersist(async () => {
      try {
        await unwrap(persistSaveHotelBudget({ tripId: trip.id, hotelBudgetCents: cents, hotelBudgetCurrency: finances?.currency || trip.hotelBudgetCurrency || "USD" }));
      } catch (error) { setHotelBudgetCents(previous); throw error; }
    });
  }

  function removeHotel(id: string) {
    const previous = hotels;
    setHotels((current) => current.filter((hotel) => hotel.id !== id));
    if (!persistable || id.startsWith("local-")) return;
    enqueuePersist(async () => {
      try { await unwrap(persistRemoveHotelStay({ tripId: trip.id, hotelId: id })); }
      catch (error) { setHotels(previous); throw error; }
    });
  }

  async function saveTransit(draft: TransitDraft) {
    setSaveState("saving");
    try {
      const saved = persistable ? await unwrap(persistSaveTransitPlan({ ...draft, tripId: trip.id })) : { id: draft.id ?? `local-transit-${crypto.randomUUID()}` };
      const next = { ...draft, id: saved.id };
      setTransitPlans((current) => draft.id ? current.map((plan) => plan.id === draft.id ? next : plan) : [...current, next]);
      setSaveState("saved");
    } catch (error) { setSaveState("error"); throw error; }
  }

  async function removeTransit(id: string) {
    setSaveState("saving");
    try {
      if (persistable) await unwrap(persistRemoveTransitPlan({ tripId: trip.id, id }));
      setTransitPlans((current) => current.filter((plan) => plan.id !== id));
      setSaveState("saved");
    } catch (error) { setSaveState("error"); throw error; }
  }

  const activity = useTripActivity(trip.id, viewer?.id, persistable);
  const moneyPeople = Array.from(new Set(trip.collaborators.map((person) => person.name.trim()).filter(Boolean)));
  if (!moneyPeople.length) moneyPeople.push(viewer?.name?.trim() || "Me");
  const selected = mapPlaces.find((place) => place.id === selectedId) ?? mapPlaces[0];
  const activeRouteStats = routeStats?.mode === routeMode && routeStats.stops === routeStops ? routeStats.stats : null;
  const minutes = activeRouteStats ? Math.max(1, Math.round(activeRouteStats.durationSeconds / 60)) : null;
  const kilometers = activeRouteStats ? (activeRouteStats.distanceMeters / 1000).toFixed(1) : null;
  const mapLegs = useMemo(() => {
    const dayView = workspaceMode === "day" && Boolean(currentPlanDate);
    if (routeStops.length < 2 || (!dayView && !routeMode)) return null;
    const rides = dayView ? dayRides : [];
    const coordinates = activeRouteStats?.geometry?.coordinates;
    const street: StreetRoute | null = coordinates?.length && activeRouteStats?.waypoints
      ? { coordinates, waypoints: activeRouteStats.waypoints, legSeconds: activeRouteStats.legSeconds ?? [] }
      : null;
    return buildMapLegs({ stops: routeStops, rides, ridePaths, mode: routeMode, street });
  }, [activeRouteStats, currentPlanDate, dayRides, ridePaths, routeMode, routeStops, workspaceMode]);
  const selectedRouteNumber = selected && routeNumbers.get(selected.id);
  const selectedMapLabel = selected?.category === "Transit" && selectedRouteNumber
    ? "TR"
    : selectedRouteNumber ? String(selectedRouteNumber).padStart(2, "0") : "·";

  return (
    <ChoiceVotesProvider value={{ votes: choiceVotes, viewerId: viewer?.id, onToggle: persistable && viewer ? toggleVote : undefined, leaders: choiceLeaders }}>
    <div className={`trip-workspace mobile-${mobileView}${assistantOpen ? " assistant-open" : ""}`} ref={workspaceRef}>
      <div className="mobile-view-switch" role="tablist" aria-label="Trip view">
        <button role="tab" aria-selected={mobileView === "list"} className={mobileView === "list" ? "active" : ""} onClick={() => setMobileView("list")} type="button"><List size={15} /> List</button>
        <button role="tab" aria-selected={mobileView === "map"} className={mobileView === "map" ? "active" : ""} onClick={() => setMobileView("map")} type="button"><MapIcon size={15} /> Map</button>
      </div>

      <div className="places-panel-logistics">
        <div className="mobile-trip-context">
          <strong className="mobile-trip-title">{details.destination}</strong>
          <button className="assistant-trigger assistant-trigger-mobile" aria-expanded={assistantOpen} onClick={() => setAssistantOpen(true)} type="button"><Sparkles size={15} /> Ask</button>
          <span className={`save-status${saveState === "error" ? " error" : ""}`} role="status">{saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : saveState === "error" ? (saveNotice || "Couldn’t save") : details.dateLabel}</span>
          <DropdownMenu><DropdownMenuTrigger asChild><button className="place-menu-trigger" aria-label="Trip options" type="button"><MoreHorizontal size={20} /></button></DropdownMenuTrigger>
            <DropdownMenuContent className="planner-menu" align="end">
              <DropdownMenuItem onSelect={() => setLogisticsOpen(true)}><Pencil size={16} /> Trip details</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setGroupOpen(true)}><Users size={16} /> Group</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setGuardOpen(true)}><ShieldCheck size={16} /> TripGuard{guardAlerts.length ? ` (${guardAlerts.length})` : ""}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setInviteOpen(true)}><Share2 size={16} /> Invite people</DropdownMenuItem>
              <DropdownMenuItem onSelect={openClaude}><MessageSquare size={16} /> Plan with Claude <NewBadge feature="claude" /></DropdownMenuItem>
              <DropdownMenuItem onSelect={openCalendar}><CalendarPlus size={16} /> Add to calendar <NewBadge feature="calendar" /></DropdownMenuItem>
              <DropdownMenuItem asChild><a href={`/trips/${trip.id}/print`}><Printer size={16} /> Printable itinerary</a></DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="places-panel-logistics-row">
          <button className="places-panel-logistics-where" onClick={() => setLogisticsOpen(true)} title="Edit trip details" type="button">
            <span>{details.destination} · {details.dateLabel}</span><Pencil size={12} aria-hidden="true" />
          </button>
          {saveState !== "idle" ? (
            <span className={`save-status${saveState === "error" ? " error" : ""}`} aria-live="polite">
              {saveState === "saving" ? "Saving" : saveState === "saved" ? "Saved" : (saveNotice || "Couldn’t save")}
            </span>
          ) : null}
          <button onClick={openClaude} type="button"><MessageSquare size={14} /> Plan with Claude <NewBadge feature="claude" /></button>
          <button onClick={openCalendar} type="button"><CalendarPlus size={14} /> Add to calendar <NewBadge feature="calendar" /></button>
          <a className="trip-bar-link" href={`/trips/${trip.id}/print`}><Printer size={14} /> Print</a>
          {persistable ? <ActivityMenu items={activity.items} now={activity.dataUpdatedAt} /> : null}
          <button onClick={() => setGroupOpen(true)} type="button"><Users size={14} /> Group</button>
          <button className={guardAlerts.length ? "tripguard-trigger alert" : "tripguard-trigger"} onClick={() => setGuardOpen(true)} type="button"><ShieldCheck size={14} /> TripGuard{guardAlerts.length ? <span className="tripguard-count">{guardAlerts.length}</span> : null}</button>
          <button onClick={() => setInviteOpen(true)} type="button"><Share2 size={14} /> Invite</button>
        </div>
      </div>

      <aside className="places-panel">
        <ActivityBanner unseen={activity.unseen} />
        {guardAlerts[0] && guardAlerts[0].severity !== "info" ? (
          <button className={`tripguard-banner ${guardAlerts[0].severity}`} onClick={() => setGuardOpen(true)} type="button">
            <ShieldCheck aria-hidden="true" size={15} />
            <span><strong>{guardAlerts[0].title}</strong>{guardAlerts.length > 1 ? ` and ${guardAlerts.length - 1} more` : ""}</span>
          </button>
        ) : null}
        {waitingDrafts.length ? (
          <button className="tripguard-banner draft" onClick={() => setReviewing(waitingDrafts)} type="button">
            <SquarePen aria-hidden="true" size={15} />
            <span><strong>{waitingDrafts.length === 1 ? `${waitingDrafts[0].appName} sent a draft` : `${waitingDrafts.length} drafts to review`}</strong>{waitingDrafts.length === 1 && waitingDrafts[0].changes.summary ? `: ${waitingDrafts[0].changes.summary}` : ""}</span>
            <em>Review</em>
          </button>
        ) : null}
        <div className="places-panel-header">
          <h1 className="sr-only">{details.title}</h1>
          <div className="places-panel-toolbar">
            <div className="workspace-mode" role="tablist" aria-label="Planning mode">
              <button role="tab" aria-selected={workspaceMode === "saved"} className={workspaceMode === "saved" ? "active" : ""} onClick={() => { setWorkspaceMode("saved"); }} type="button"><Bookmark size={14} /> Saved places</button>
              <button role="tab" aria-selected={workspaceMode === "day"} className={workspaceMode === "day" ? "active" : ""} onClick={() => { setWorkspaceMode("day"); setActiveDate((current) => current ?? planDates[0] ?? null); }} type="button"><CalendarDays size={14} /> Day plan</button>
              <button role="tab" aria-selected={workspaceMode === "hotels"} className={workspaceMode === "hotels" ? "active" : ""} onClick={() => setWorkspaceMode("hotels")} type="button"><BedDouble size={14} /> Hotels</button>
              <button role="tab" aria-selected={workspaceMode === "agenda"} className={workspaceMode === "agenda" ? "active" : ""} onClick={() => setWorkspaceMode("agenda")} type="button"><FileText size={14} /> Agenda</button>
              <button role="tab" aria-selected={workspaceMode === "money"} className={workspaceMode === "money" ? "active" : ""} onClick={() => setWorkspaceMode("money")} type="button"><Wallet size={14} /> Money</button>
            </div>
            <div className="trip-header-actions">
              <button className="assistant-trigger" aria-expanded={assistantOpen} onClick={() => setAssistantOpen((current) => !current)} type="button"><Sparkles size={15} /> Ask AI</button>
              <button className="icon-button trip-options" aria-label="Add a place" onClick={() => setAddOpen(true)} type="button"><Plus size={19} /></button>
            </div>
          </div>
          {workspaceMode === "saved" || workspaceMode === "day" ? (
            <>
            <details className="mobile-find">
              <summary><Search size={15} />{placeQuery || filter !== "All" ? "Search & filters active" : "Search & filter"}<SlidersHorizontal size={15} /></summary>
              <div>
                <input aria-label="Search places on mobile" value={placeQuery} onChange={(event) => setPlaceQuery(event.target.value)} placeholder="Search places" type="search" />
                <select aria-label="Place category" value={filter} onChange={(event) => setFilter(event.target.value as PlaceCategory | "All")}><option value="All">All categories</option>{PLACE_CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select>
              </div>
            </details>
            <div className="places-panel-find">
              {workspaceMode === "saved" ? (
                <div className="filter-scroll" aria-label="Filter places">
                  <button aria-pressed={filter === "All"} className={`filter-pill filter-all${filter === "All" ? " active" : ""}`} onClick={() => setFilter("All")} type="button">All</button>
                  {PLACE_CATEGORIES.map((item) => {
                    const Icon = categoryIcons[item];
                    return <button aria-pressed={filter === item} className={`filter-pill ${categoryClass(item)}${filter === item ? " active" : ""}`} onClick={() => setFilter(item)} key={item} type="button"><Icon size={13} /> {item}</button>;
                  })}
                </div>
              ) : (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button aria-label={`Place category: ${filter === "All" ? "all categories" : filter}`} className={`day-filter-trigger${filter !== "All" ? " active" : ""}`} type="button">
                      {filter === "All" ? <SlidersHorizontal size={14} aria-hidden="true" /> : (() => { const Icon = categoryIcons[filter]; return <Icon size={14} aria-hidden="true" />; })()}
                      {filter === "All" ? "All categories" : filter}
                      <ChevronDown size={14} aria-hidden="true" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="choice-menu">
                    <DropdownMenuRadioGroup value={filter} onValueChange={(value) => setFilter(value as PlaceCategory | "All")}>
                      <DropdownMenuRadioItem value="All"><SlidersHorizontal size={15} /> All categories</DropdownMenuRadioItem>
                      <DropdownMenuSeparator />
                      {PLACE_CATEGORIES.map((item) => {
                        const Icon = categoryIcons[item];
                        return <DropdownMenuRadioItem key={item} value={item}><span className={`choice-menu-swatch ${categoryClass(item)}`}><Icon size={13} /></span> {item}</DropdownMenuRadioItem>;
                      })}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              <div className="place-find">
                <Search size={14} aria-hidden="true" />
                <input
                  aria-label="Search places"
                  onChange={(event) => setPlaceQuery(event.target.value)}
                  placeholder="Search places"
                  value={placeQuery}
                />
                {placeQuery ? (
                  <button aria-label="Clear search" onClick={() => setPlaceQuery("")} type="button"><X size={12} /></button>
                ) : null}
              </div>
            </div>
            </>
          ) : null}
        </div>

        <div className="place-list">
          <BoardWelcome
            onAddPlace={() => setAddOpen(true)}
            onAsk={() => setAssistantOpen(true)}
            onInvite={() => setInviteOpen(true)}
            people={trip.collaborators.length}
            places={places.length}
            tripId={trip.id}
          />
          {workspaceMode === "money" || workspaceMode === "day" || workspaceMode === "hotels" ? null : <JourneyBoard
            bookingDetails={bookingDetails}
            flights={flights}
            onAdd={(mode) => setFlightEditor({ mode, flight: null })}
            onEdit={(flight) => setFlightEditor({ mode: journeyModeOf(flight), flight })}
            onImport={() => setImportOpen(true)}
          />}
          {workspaceMode === "saved" ? visiblePlaces.map((place) => {
            const originalIndex = places.findIndex((item) => item.id === place.id);
            const number = String(originalIndex + 1).padStart(2, "0");
            return (
              <article
                className={`saved-place${selectedId === place.id ? " selected" : ""}`}
                id={`place-${place.id}`}
                onClick={() => setSelectedId(place.id)}
                onKeyDown={(event) => {
                  if (event.currentTarget !== event.target) return;
                  if (event.key === "Enter" || event.key === " ") setSelectedId(place.id);
                }}
                tabIndex={0}
                aria-current={selectedId === place.id || undefined}
                aria-label={`Show ${place.name} on the map`}
                key={place.id}
              >
                <div className="itinerary-rail"><span>{number}</span><i /></div>
                <PlaceTile category={place.category} icon={categoryIcons[place.category] ?? MapPin} />
                <div className="saved-place-copy">
                  <p className="place-kicker">
                    <span className={`category-tag ${categoryClass(place.category)}`}>{place.category}</span>
                    {place.neighborhood ? <span className="place-hood">{place.neighborhood}</span> : null}
                  </p>
                  <h2>{place.name}</h2>
                  <small className="place-address">
                    {place.address}
                    <a
                      href={buildGoogleMapsPlaceUrl(place)}
                      aria-label={`Open ${place.name} in Google Maps`}
                      onClick={(event) => event.stopPropagation()}
                      rel="noreferrer"
                      target="_blank"
                    >
                      <MapPin size={13} />
                    </a>
                  </small>
                  {place.note ? <p className="place-note">{place.note}</p> : null}
                  <button className="place-plan-link" onClick={(event) => { event.stopPropagation(); setPlaceEditor(place); }} type="button"><CalendarDays size={13} /> {place.plannedDate ? formatDayHeading(place.plannedDate).date : "Add to a day"}</button>
                  <div className="place-actions">
                    <span className="contributor">Added by {place.addedBy}</span>
                    {place.sourceUrl ? <a href={place.sourceUrl} onClick={(event) => event.stopPropagation()} target="_blank" rel="noreferrer">Original source <ExternalLink size={13} /></a> : null}
                  </div>
                </div>
                <PlaceActions place={place} onEdit={() => setPlaceEditor(place)} onToggleSaved={() => toggleSaved(place.id)} onRemove={() => removePlace(place.id)} />
              </article>
            );
          }) : workspaceMode === "day" ? (
            <DayPlan
              currentDate={currentPlanDate}
              cities={cities}
              dates={planDates}
              dayNotes={dayNotes}
              flights={flights}
              dayHotel={activeHotel}
              routeStops={routeStops}
              routeNumbers={routeNumbers}
              transitPlans={transitPlans}
              onSaveTransit={saveTransit}
              onRemoveTransit={removeTransit}
              filter={filter}
              query={placeQuery}
              onAddNote={addNote}
              onFocusDate={setActiveDate}
              onAddJourney={(mode) => setFlightEditor({ mode, flight: null })}
              onImportBookings={() => setImportOpen(true)}
              onEditFlight={(flight) => setFlightEditor({ mode: journeyModeOf(flight), flight })}
              onAddHotel={() => setHotelEditor("new")}
              onEditHotel={(hotel) => setHotelEditor(hotel)}
              onEditPlace={(place) => setPlaceEditor(place)}
              onChooseStop={chooseDayStop}
              choicePending={saveState === "saving"}
              onRemoveNote={removeNote}
              onRemovePlace={removePlace}
              onSelectPlace={setSelectedId}
              onReorderDay={reorderDay}
              onToggleSaved={toggleSaved}
              onUpdateNote={updateNote}
              places={places}
              selectedId={selectedId}
            />
          ) : workspaceMode === "hotels" ? (
            <HotelsPanel
              budgetCents={hotelBudgetCents}
              cities={cities}
              currency={finances?.currency || trip.hotelBudgetCurrency || "USD"}
              destination={details.destination}
              hotels={hotels}
              onAdd={() => setHotelQuoteEditor("new")}
              onBudgetChange={saveHotelBudget}
              onEdit={(hotel) => setHotelQuoteEditor(hotel)}
              onSelect={chooseHotel}
            />
          ) : workspaceMode === "money" ? (
            <FinancePanel
              dates={itineraryDates}
              defaultPeople={moneyPeople}
              finances={finances}
              key={`money-${panelVersion}`}
              onChange={setFinances}
              flights={flights}
              hotels={hotels}
              onSaveState={setSaveState}
              persistable={persistable}
              tripId={trip.id}
            />
          ) : (
            <AgendaPanel
              agenda={{ ...trip.agenda, brief: agendaBrief }}
              cities={cities}
              destination={details.destination}
              key={`agenda-${panelVersion}`}
              onChange={setAgendaBrief}
              flights={flights}
              hotels={hotels}
              onSaveState={setSaveState}
              persistable={persistable}
              title={details.title}
              tripId={trip.id}
            />
          )}
          {workspaceMode === "saved" && !visiblePlaces.length ? (
            <div className="empty-filter">
              <p>{placeQuery.trim() ? `No places match “${placeQuery.trim()}”.` : `No ${filter.toLowerCase()} places yet.`}</p>
              {placeQuery.trim() ? null : <button onClick={() => setAddOpen(true)} type="button">Add the first one <Plus size={15} /></button>}
            </div>
          ) : null}
          {workspaceMode === "saved" ? <button className="add-place-row" onClick={() => setAddOpen(true)} type="button"><span><Plus size={18} /></span><div><strong>Add another place</strong><small>Search {details.destination}</small></div></button> : null}
        </div>
      </aside>

      <section className="map-panel">
        <TripMap
          destination={details.destination}
          focusedSuggestionId={focusedSuggestionId}
          hotels={mapHotels}
          mapToken={mapToken}
          onAddSuggestion={addSuggestionFromMap}
          onClearSuggestions={() => { setAssistantSuggestions([]); setFocusedSuggestionId(null); }}
          onFocusSuggestion={setFocusedSuggestionId}
          onSelect={selectMapPlace}
          places={mapPlaces}
          legs={mapLegs}
          routeCoordinates={routeCoordinates}
          routeNumbers={routeNumbers}
          selectedId={selectedId}
          suggestions={mapSuggestions}
        />
        <SplitHandle handleRef={splitHandleRef} workspaceRef={workspaceRef} />
        <div className="map-topbar">
          <button className={`route-button${routeMode ? " active" : ""}`} disabled={!routeAvailable} onClick={() => setRouteMode((current) => current ?? "walking")} type="button"><Route size={16} /> {routeMode ? "Route active" : "Plan a route"}</button>
        </div>
        {selected ? <button className={`mobile-place-peek${selected.category === "Transit" ? " transit" : ""}`} onClick={() => revealPlace(selected.id)} type="button"><span>{selectedMapLabel}</span><strong>{selected.name}</strong><small>{selected.neighborhood} · View details</small></button> : null}
        {routeMode && routeAvailable ? (
          <div className="route-dock">
            <header><div><p className="eyebrow">Route preview</p><strong>{routeStops.length} stops · {kilometers ?? "…"} km</strong></div><button className="icon-button" onClick={() => setRouteMode(null)} aria-label="Close route preview" type="button"><X size={18} /></button></header>
            <div className="mode-picker">
              {(["walking", "cycling", "driving"] as TravelMode[]).map((mode) => (
                <button className={routeMode === mode ? "active" : ""} onClick={() => setRouteMode(mode)} key={mode} type="button">
                  {mode === "walking" ? <Footprints size={15} /> : mode === "cycling" ? <Bike size={15} /> : <Navigation size={15} />}<span>{mode}</span>
                </button>
              ))}
            </div>
            <div className="route-summary"><div><strong>{minutes ?? "—"}</strong><small>min</small></div><p>A planning preview. Your navigation app handles live directions.</p><button className="button button-ink" onClick={() => setNavOpen(true)} type="button"><Navigation size={16} /> Start</button></div>
          </div>
        ) : null}
      </section>

      <button className="mobile-add-button" onClick={() => setAddOpen(true)} aria-label="Add a place" type="button"><Plus size={22} /></button>
      <TripAssistant
        focusedSuggestionId={focusedSuggestionId}
        onAddPlaces={addAssistantPicks}
        onApplyChanges={viewer ? applyAssistantChanges : undefined}
        onClose={closeAssistant}
        onShowOnMap={showSuggestionOnMap}
        onSuggestionsChange={updateSuggestions}
        open={assistantOpen}
        savedPlaceIds={savedPlaceIds}
        signedIn={Boolean(viewer)}
        trip={{ id: trip.id, title: details.title, destination: details.destination, hotelName: hotels[0]?.name, firstDate: planDates[0] }}
        viewerName={viewer?.name}
      />
      {addOpen ? (
        <AddPlaceDialog
          dates={itineraryDates}
          destination={details.destination}
          initialPlannedDate={workspaceMode === "day" ? currentPlanDate : null}
          onAdd={addPlace}
          onClose={() => setAddOpen(false)}
        />
      ) : null}
      {placeEditor ? <EditPlaceDialog dates={planDates} onClose={() => setPlaceEditor(null)} onSave={savePlaceEdit} place={placeEditor} places={places} /> : null}
      {flightEditor ? (
        <FlightPlanDialog
          cities={cities}
          flight={flightEditor.flight}
          initialDate={activeDate ?? planDates[0] ?? ""}
          mode={flightEditor.mode}
          onClose={() => setFlightEditor(null)}
          onDelete={removeFlight}
          onSave={saveFlight}
        />
      ) : null}
      {importOpen ? <ImportBookingDialog cities={cities} inbox={persistable ? trip.inbox : undefined} tripId={persistable ? trip.id : undefined} onAddHotel={(stay, extras) => saveHotel(stay, "new", extras)} onAddJourney={(journey, extras) => saveFlight(journey, extras)} onClose={() => setImportOpen(false)} tripStart={planDates[0]} /> : null}
      {hotelEditor ? <HotelStayDialog cities={cities} dates={planDates} destination={details.destination} flights={flights} hotel={hotelEditor === "new" ? null : hotelEditor} hotels={plannedHotels} initialDate={activeDate ?? planDates[0] ?? ""} onClose={() => setHotelEditor(null)} onDelete={removeHotel} onSave={saveHotel} /> : null}
      {hotelQuoteEditor ? <HotelQuoteDialog cities={cities} currency={finances?.currency || trip.hotelBudgetCurrency || "USD"} dates={planDates.length ? planDates : itineraryDates} destination={details.destination} hotel={hotelQuoteEditor === "new" ? null : hotelQuoteEditor} onClose={() => setHotelQuoteEditor(null)} onDelete={removeHotel} onSave={(draft) => saveHotel(draft, hotelQuoteEditor)} /> : null}
      {claudeOpen ? <ClaudeDialog demo={!persistable} onClose={() => setClaudeOpen(false)} tripTitle={details.title} /> : null}
      {calendarOpen ? <CalendarDialog demo={!persistable} onClose={() => setCalendarOpen(false)} tripId={trip.id} /> : null}
      {inviteOpen ? <InviteDialog demo={!persistable} onClose={() => setInviteOpen(false)} tripId={trip.id} /> : null}
      {groupOpen ? (
        <GroupDialog
          budgets={budgetBreakdown({ travelers: trip.travelers, finances })}
          decisions={trip.decisions}
          demo={!persistable}
          isOwner={trip.collaborators.some((person) => person.id === viewer?.id && person.role === "owner")}
          onClose={() => setGroupOpen(false)}
          travelers={trip.travelers ?? trip.collaborators.map((person, index) => ({ userId: person.id ?? `guest-${index}`, name: person.name, preferences: EMPTY_PREFERENCES, source: "none" as const }))}
          tripCurrency={finances?.currency ?? trip.hotelBudgetCurrency ?? "USD"}
          tripId={trip.id}
          viewerId={viewer?.id}
        />
      ) : null}
      {reviewing ? (
        <TripDraftsDialog
          drafts={reviewing}
          onApply={applyAssistantChanges}
          onClose={() => setReviewing(null)}
          onDecided={(draftId) => setWaitingDrafts((current) => current.filter((draft) => draft.id !== draftId))}
          tripId={trip.id}
        />
      ) : null}
      {guardOpen ? (
        <TripGuardDialog
          demo={!persistable}
          onClose={() => setGuardOpen(false)}
          tripId={trip.id}
          view={trip.tripguard ?? { enabled: false, incidents: [], checks: [] }}
        />
      ) : null}
      {logisticsOpen ? (
        <TripLogisticsDialog
          canDelete={viewerIsOwner}
          onClose={() => setLogisticsOpen(false)}
          onSave={(next) => {
            setDetails(next);
            router.refresh();
          }}
          trip={{ ...details, id: trip.id }}
        />
      ) : null}
      {navOpen && routeAvailable ? (
        <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setNavOpen(false)}>
          <section className="nav-dialog" ref={navDialogRef} role="dialog" aria-modal="true" aria-labelledby="nav-title" tabIndex={-1}>
            <button className="icon-button nav-close" onClick={() => setNavOpen(false)} aria-label="Close" type="button"><X size={19} /></button>
            <span className="nav-compass"><Navigation size={27} /></span>
            <p className="eyebrow">Hand off the route</p><h2 id="nav-title">Ready to go?</h2><p>Open the route in the navigation app you use on the road.</p>
            <a className="button button-ink button-full" href={buildGoogleMapsUrl(routeStops, routeMode ?? "walking")} target="_blank" rel="noreferrer">Open Google Maps <ExternalLink size={16} /></a>
            <a className="button button-ghost button-full" href={buildAppleMapsUrl(routeStops, routeMode ?? "walking")} target="_blank" rel="noreferrer">{activeHotel ? "Open Apple Maps to first stop" : "Open Apple Maps"} <ExternalLink size={16} /></a>
          </section>
        </div>
      ) : null}
    </div>
    </ChoiceVotesProvider>
  );
}

function JourneyBoard({
  bookingDetails,
  flights,
  onAdd,
  onEdit,
  onImport,
}: {
  bookingDetails: BookingDetailsMap;
  flights: Flight[];
  onAdd: (mode: JourneyMode) => void;
  onEdit: (flight: Flight) => void;
  onImport: () => void;
}) {
  const sorted = [...flights].sort((left, right) => `${left.plannedDate} ${left.departureTime}`.localeCompare(`${right.plannedDate} ${right.departureTime}`));
  const [open, setOpen] = useState(false);
  const next = sorted[0];
  const summary = next
    ? `${sorted.length} ${sorted.length === 1 ? "trip" : "trips"} · ${next.departureAirport} → ${next.arrivalAirport}, ${formatDayHeading(next.plannedDate).date}`
    : "Add flights, trains, or buses, or paste a booking email";
  const airArcs = validFlightArcs(
    sorted
      .filter((flight) => journeyModeOf(flight) === "flight")
      .map((flight) => ({
        id: flight.id,
        from: flight.departureAirport,
        to: flight.arrivalAirport,
      })),
  );
  return (
    <section className={`journey-board${open && sorted.length ? " open" : ""}`} aria-label="Getting there">
      <div className="journey-board-head">
        {sorted.length ? (
          <button className="journey-board-toggle" aria-expanded={open} onClick={() => setOpen((current) => !current)} type="button">
            <Plane size={15} />
            <span><strong>Getting there</strong><small>{summary}</small></span>
            <ChevronDown className="journey-board-chevron" size={16} />
          </button>
        ) : (
          <span className="journey-board-toggle"><Plane size={15} /><span><strong>Getting there</strong><small>{summary}</small></span></span>
        )}
        <DropdownMenu><DropdownMenuTrigger asChild><button className="button button-small journey-board-add" type="button"><Plus size={14} /> Add</button></DropdownMenuTrigger>
          <DropdownMenuContent className="planner-menu" align="end">
            <DropdownMenuItem onSelect={() => onAdd("flight")}><Plane size={16} /> Flight</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onAdd("train")}><TrainFront size={16} /> Train</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onAdd("bus")}><Bus size={16} /> Bus</DropdownMenuItem>
            <DropdownMenuItem onSelect={onImport}><ClipboardPaste size={16} /> Import from email</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {open && sorted.length ? (
        <>
          {airArcs.length ? <FlightArcMap arcs={airArcs} className="journey-flight-map" animate /> : null}
          <div className="flight-list">
            {sorted.map((flight) => {
              const mode = journeyModeOf(flight);
              return (
                <button className="flight-strip" key={flight.id} onClick={() => onEdit(flight)} type="button">
                  <span className="flight-strip-icon"><JourneyIcon mode={mode} /></span>
                  <span className="flight-strip-route">
                    <small>{formatDayHeading(flight.plannedDate).date} · {[flight.airline, flight.flightNumber].filter(Boolean).join(" · ") || mode}{bookingDetails[bookingKey("journey", flight.id)]?.confirmationCode ? ` · Ref ${bookingDetails[bookingKey("journey", flight.id)].confirmationCode}` : ""}</small>
                    <strong>{flight.departureAirport}<ArrowRight size={14} />{flight.arrivalAirport}</strong>
                  </span>
                  <span className="flight-strip-times">
                    <strong>{flight.departureTime} <span>→</span> {flight.arrivalTime}</strong>
                    <small>{flight.plannedDate === flight.arrivalDate ? "Same day" : `Arrives ${formatDayHeading(flight.arrivalDate).date}`}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </>
      ) : null}
    </section>
  );
}

const MAP_SPLIT_KEY = "tripboard:map-split";
const DEFAULT_MAP_SPLIT = 44;
const MIN_MAP_SPLIT = 26;
const MAX_MAP_SPLIT = 64;

function clampMapSplit(value: number) {
  return Math.min(MAX_MAP_SPLIT, Math.max(MIN_MAP_SPLIT, value));
}

function readMapSplit() {
  try {
    const value = Number(window.localStorage.getItem(MAP_SPLIT_KEY));
    return Number.isFinite(value) && value > 0 ? clampMapSplit(value) : null;
  } catch {
    return null;
  }
}

function saveMapSplit(value: number) {
  try {
    window.localStorage.setItem(MAP_SPLIT_KEY, String(Math.round(value * 10) / 10));
  } catch {
    // Private windows can refuse storage; the split still works for this visit.
  }
}

/** Written straight to the DOM so dragging never re-renders the whole workspace. */
function applyMapSplit(workspace: HTMLElement | null, handle: HTMLElement | null, value: number) {
  workspace?.style.setProperty("--map-split", `${value}%`);
  handle?.setAttribute("aria-valuenow", String(Math.round(value)));
}

/** The draggable divider between the map and the list on wide screens. */
function SplitHandle({ handleRef, workspaceRef }: { handleRef: React.RefObject<HTMLDivElement | null>; workspaceRef: React.RefObject<HTMLDivElement | null> }) {
  const current = () => {
    const raw = workspaceRef.current?.style.getPropertyValue("--map-split");
    return raw ? Number.parseFloat(raw) : DEFAULT_MAP_SPLIT;
  };

  function set(value: number, persist: boolean) {
    const next = clampMapSplit(value);
    applyMapSplit(workspaceRef.current, handleRef.current, next);
    if (persist) saveMapSplit(next);
  }

  function startDrag(event: React.PointerEvent<HTMLDivElement>) {
    const workspace = workspaceRef.current;
    if (!workspace || event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    workspace.classList.add("resizing");
    const rect = workspace.getBoundingClientRect();
    const move = (moveEvent: PointerEvent) => set(((moveEvent.clientX - rect.left) / rect.width) * 100, false);
    const stop = () => {
      workspace.classList.remove("resizing");
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", stop);
      handle.removeEventListener("pointercancel", stop);
      saveMapSplit(current());
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop);
    handle.addEventListener("pointercancel", stop);
  }

  function nudge(event: React.KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 8 : 2;
    if (event.key === "ArrowLeft") set(current() - step, true);
    else if (event.key === "ArrowRight") set(current() + step, true);
    else if (event.key === "Home") set(MIN_MAP_SPLIT, true);
    else if (event.key === "End") set(MAX_MAP_SPLIT, true);
    else return;
    event.preventDefault();
  }

  return (
    <div
      aria-label="Resize map and list"
      aria-orientation="vertical"
      aria-valuemax={MAX_MAP_SPLIT}
      aria-valuemin={MIN_MAP_SPLIT}
      aria-valuenow={DEFAULT_MAP_SPLIT}
      className="split-handle"
      onDoubleClick={() => set(DEFAULT_MAP_SPLIT, true)}
      onKeyDown={nudge}
      onPointerDown={startDrag}
      ref={handleRef}
      role="separator"
      tabIndex={0}
      title="Drag to resize · double-click to reset"
    >
      <span aria-hidden="true" />
    </div>
  );
}

function DayPlan({
  transitPlans,
  onSaveTransit,
  onRemoveTransit,
  currentDate,
  cities,
  dates,
  dayNotes,
  flights,
  dayHotel,
  routeStops,
  routeNumbers,
  filter,
  query,
  onAddNote,
  onAddJourney,
  onImportBookings,
  onEditFlight,
  onAddHotel,
  onEditHotel,
  onEditPlace,
  onChooseStop,
  choicePending,
  onFocusDate,
  onReorderDay,
  onRemoveNote,
  onRemovePlace,
  onSelectPlace,
  onToggleSaved,
  onUpdateNote,
  places,
  selectedId,
}: {
  transitPlans: TransitPlan[];
  onSaveTransit: (draft: TransitDraft) => Promise<void>;
  onRemoveTransit: (id: string) => Promise<void>;
  currentDate: string | null;
  cities: CityStop[];
  dates: string[];
  dayNotes: DayNote[];
  flights: Flight[];
  dayHotel: HotelStay | null;
  routeStops: RouteStop[];
  routeNumbers: ReadonlyMap<string, number>;
  filter: PlaceCategory | "All";
  query: string;
  onAddNote: (plannedDate: string, note: string) => void;
  onAddJourney: (mode: JourneyMode) => void;
  onImportBookings: () => void;
  onEditFlight: (flight: Flight) => void;
  onAddHotel: () => void;
  onEditHotel: (hotel: HotelStay) => void;
  onEditPlace: (place: Place) => void;
  onChooseStop: (place: Place) => void;
  choicePending: boolean;
  onFocusDate: (plannedDate: string | null) => void;
  onRemoveNote: (noteId: string) => void;
  onRemovePlace: (placeId: string) => void;
  onSelectPlace: (placeId: string) => void;
  onReorderDay: (plannedDate: string, placeIds: string[]) => void;
  onToggleSaved: (placeId: string) => void;
  onUpdateNote: (noteId: string, note: string) => void;
  places: Place[];
  selectedId: string;
}) {
  const categoryMatches = (category: PlaceCategory) => filter === "All" || category === filter;
  const visiblePlace = (place: Place) => categoryMatches(place.category) && placeMatchesQuery(place, query);
  const unplannedPlaces = places.filter((place) => !place.plannedDate && visiblePlace(place));
  const hasUnplannedPage = places.some((place) => !place.plannedDate);
  const totalPages = dates.length + (hasUnplannedPage ? 1 : 0);
  const pageIndex = currentDate ? dates.indexOf(currentDate) : dates.length;
  const label = currentDate ? formatDayHeading(currentDate) : null;
  const notes = currentDate
    ? dayNotes
      .filter((note) => note.plannedDate === currentDate)
      .sort((left, right) => left.sortOrder - right.sortOrder)
    : [];
  const dayFlights: { flight: Flight; moment: "departing" | "arriving" }[] = currentDate
    ? flights
      .flatMap((flight) => {
        if (flight.plannedDate === currentDate) return [{ flight, moment: "departing" as "departing" | "arriving" }];
        if (flight.arrivalDate === currentDate) return [{ flight, moment: "arriving" as "departing" | "arriving" }];
        return [];
      })
      .toSorted((left, right) => (left.moment === "departing" ? left.flight.departureTime : left.flight.arrivalTime).localeCompare(right.moment === "departing" ? right.flight.departureTime : right.flight.arrivalTime))
    : [];
  const searching = Boolean(query.trim());
  const matchedPlaces = places
    .filter(visiblePlace)
    .sort((left, right) => {
      const dateCmp = (left.plannedDate ?? "zzz").localeCompare(right.plannedDate ?? "zzz");
      if (dateCmp !== 0) return dateCmp;
      return (left.daySortOrder ?? 0) - (right.daySortOrder ?? 0);
    });
  const dayPlaces = searching
    ? matchedPlaces
    : currentDate
      ? placesOnDay(places, currentDate).filter(visiblePlace)
      : unplannedPlaces;
  const stopCount = routeNumbers.size;
  const canReorder = Boolean(!searching && currentDate && filter === "All" && dayPlaces.length > 1);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [transitDraft, setTransitDraft] = useState<{ fromId: string; toId: string; plan: TransitPlan | null } | null>(null);
  const [removingTransitId, setRemovingTransitId] = useState<string | null>(null);
  const [transitError, setTransitError] = useState("");
  const [draftDate, setDraftDate] = useState(currentDate);
  if (draftDate !== currentDate) {
    setDraftDate(currentDate);
    setTransitDraft(null);
  }

  function movePage(delta: number) {
    const nextIndex = Math.min(Math.max(pageIndex + delta, 0), Math.max(0, totalPages - 1));
    onFocusDate(dates[nextIndex] ?? null);
  }

  function reorderPlace(placeId: string, targetIndex: number) {
    if (!currentDate) return;
    const fromIndex = dayPlaces.findIndex((place) => place.id === placeId);
    if (fromIndex < 0 || fromIndex === targetIndex) return;
    const next = [...dayPlaces];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(targetIndex, 0, moved);
    onReorderDay(currentDate, next.map((place) => place.id));
  }

  function movePlace(placeId: string, direction: -1 | 1) {
    const fromIndex = dayPlaces.findIndex((place) => place.id === placeId);
    const targetIndex = fromIndex + direction;
    if (targetIndex < 0 || targetIndex >= dayPlaces.length) return;
    reorderPlace(placeId, targetIndex);
  }

  const dayTransit = currentDate ? transitPlans.filter((plan) => plan.plannedDate === currentDate) : [];
  const routeIndices = new Map(routeStops.map((stop, index) => [stop.id, index]));
  const dayRows = [
    ...(dayHotel ? [{ stop: routeStops[0], place: null, placeIndex: -1 }] : []),
    ...dayPlaces.map((place, placeIndex) => ({ stop: place, place, placeIndex })),
  ];
  const legs = transitLegs(routeStops, dayTransit.filter((ride) => routeIndices.has(ride.from.id) && routeIndices.has(ride.to.id)));
  const placedTransitIds = new Set(legs.flatMap((leg) => [leg.direct?.id, ...leg.other.map((plan) => plan.id)].filter((id): id is string => Boolean(id))));
  const leftoverPlans = dayTransit.filter((plan) => !placedTransitIds.has(plan.id));

  async function removeTransitRide(id: string) {
    setRemovingTransitId(id);
    setTransitError("");
    try {
      await onRemoveTransit(id);
      setTransitDraft((current) => current?.plan?.id === id ? null : current);
    } catch {
      setTransitError("Couldn’t remove this ride. Try again.");
    } finally {
      setRemovingTransitId(null);
    }
  }

  function renderTransitEditor() {
    if (!currentDate || !transitDraft) return null;
    const savedEndpoints = transitDraft.plan ? [transitDraft.plan.from, transitDraft.plan.to]
      .filter((stop) => !routeIndices.has(stop.id)) : [];
    return (
      <div className="transit-leg-editor">
        <TransitEditor
          key={`${transitDraft.fromId}-${transitDraft.toId}-${transitDraft.plan?.id ?? "new"}`}
          cities={cities}
          date={currentDate}
          initialFromId={transitDraft.fromId}
          initialToId={transitDraft.toId}
          plan={transitDraft.plan}
          stops={[...routeStops, ...savedEndpoints]}
          onCancel={() => setTransitDraft(null)}
          onSave={async (draft) => { await onSaveTransit(draft); setTransitDraft(null); }}
        />
      </div>
    );
  }

  return (
    <div className="day-plan">
      {searching ? (
        <p className="day-search-count">{matchedPlaces.length} {matchedPlaces.length === 1 ? "match" : "matches"} across the trip</p>
      ) : (
        <header className="day-hero">
          <div className="day-hero-top">
            <div className="day-hero-title">
              <span className="day-hero-kicker">
                {currentDate ? `Day ${pageIndex + 1} of ${dates.length}` : "Unscheduled"}
                {currentDate && stopCount ? ` · ${stopCount} ${stopCount === 1 ? "stop" : "stops"}` : ""}
              </span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button aria-label="Choose day" className="day-hero-picker" type="button">
                    <strong>{label ? <>{label.day}, {label.date}</> : "Saved for later"}<ChevronDown size={16} aria-hidden="true" /></strong>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="choice-menu day-choice-menu">
                  <DropdownMenuRadioGroup value={currentDate ?? ""} onValueChange={(value) => onFocusDate(value || null)}>
                    {dates.map((date, index) => {
                      const heading = formatDayHeading(date);
                      const stops = includedStopsOnDay(places, date).length;
                      return (
                        <DropdownMenuRadioItem key={date} value={date}>
                          <span className="day-choice-index">{index + 1}</span>
                          <span className="day-choice-label">{heading.day.slice(0, 3)}, {heading.date}</span>
                          <span className="day-choice-count">{stops ? `${stops} ${stops === 1 ? "stop" : "stops"}` : "Free"}</span>
                        </DropdownMenuRadioItem>
                      );
                    })}
                    {hasUnplannedPage ? (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuRadioItem value=""><span className="day-choice-index"><Bookmark size={11} /></span><span className="day-choice-label">Saved for later</span></DropdownMenuRadioItem>
                      </>
                    ) : null}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <div className="day-hero-nav" aria-label="Day pages">
              <button aria-label="Previous day" onClick={() => movePage(-1)} disabled={pageIndex === 0} type="button"><ChevronLeft size={17} /></button>
              <button aria-label="Next day" onClick={() => movePage(1)} disabled={pageIndex >= totalPages - 1} type="button"><ChevronRight size={17} /></button>
            </div>
          </div>
          {currentDate ? (
            <>
              <DayWeather coordinates={dayHotel?.coordinates ?? dayPlaces[0]?.coordinates ?? null} date={currentDate} />
              {notes.length ? (
                <div className="day-hero-notes" aria-label="Notes for this day">
                  {notes.map((note) => <DayNoteRow key={note.id} note={note} onRemove={onRemoveNote} onUpdate={onUpdateNote} />)}
                </div>
              ) : null}
              <div className="day-hero-actions">
                <details className="day-notes-disclosure" key={currentDate}>
                  <summary><Plus size={14} /> {notes.length ? "Add another note" : "Add a note"}</summary>
                  <div className="day-notes">
                    <NoteComposer onAdd={(note) => onAddNote(currentDate, note)} />
                  </div>
                </details>
                <DropdownMenu><DropdownMenuTrigger asChild><button className="day-add-button" type="button"><Plus size={14} /> Add to day</button></DropdownMenuTrigger>
                  <DropdownMenuContent className="planner-menu" align="end">
                    <DropdownMenuItem onSelect={() => dayHotel ? onEditHotel(dayHotel) : onAddHotel()}><BedDouble size={16} /> {dayHotel ? "Edit hotel stay" : "Add hotel stay"}</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onAddJourney("flight")}><Plane size={16} /> Add flight</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onAddJourney("train")}><TrainFront size={16} /> Add train</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onAddJourney("bus")}><Bus size={16} /> Add bus</DropdownMenuItem>
                    <DropdownMenuItem onSelect={onImportBookings}><ClipboardPaste size={16} /> Import from email</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </>
          ) : null}
        </header>
      )}
      {searching ? (
        <section className="day-section">
          <header>
            <div>
              <span>Search</span>
              <h2>{query.trim()}</h2>
            </div>
          </header>
          <div className="day-place-list">
            {matchedPlaces.map((place) => {
              return (
                <DayPlaceRow
                  canMoveDown={false}
                  canMoveUp={false}
                  canReorder={false}
                  cities={cities}
                  dragging={false}
                  dropTarget={false}
                  key={place.id}
                  number={routeNumbers.get(place.id)}
                  choicePending={choicePending}
                  onChooseStop={() => onChooseStop(place)}
                  onDragEnd={() => undefined}
                  onDragOver={() => undefined}
                  onDragStart={() => undefined}
                  onDrop={() => undefined}
                  onMoveDown={() => undefined}
                  onMoveUp={() => undefined}
                  onEdit={() => onEditPlace(place)}
                  onRemove={() => onRemovePlace(place.id)}
                  onSelect={onSelectPlace}
                  onToggleSaved={onToggleSaved}
                  place={place}
                  selected={selectedId === place.id}
                />
              );
            })}
            {!matchedPlaces.length ? <p className="day-empty">No matching places.</p> : null}
          </div>
        </section>
      ) : null}
      {!searching && currentDate && label ? (
        <section className="day-section active">
          <div className="day-place-list">
            {dayRows.map(({ stop, place, placeIndex }) => {
              const index = routeIndices.get(stop.id) ?? -1;
              const leg = index >= 0 ? legs[index] : undefined;
              const direct = leg?.direct ?? null;
              const next = routeStops[index + 1];
              const editingHere = transitDraft?.fromId === stop.id && (
                transitDraft.plan ? placedTransitIds.has(transitDraft.plan.id) : Boolean(leg && routeIndices.has(transitDraft.toId))
              );
              return (
                <Fragment key={stop.id}>
                  {place ? (
                    <DayPlaceRow
                      canMoveDown={placeIndex < dayPlaces.length - 1}
                      canMoveUp={placeIndex > 0}
                      cities={cities}
                      canReorder={canReorder}
                      dragging={draggingId === place.id}
                      dropTarget={dropTargetId === place.id}
                      number={routeNumbers.get(place.id)}
                      choicePending={choicePending}
                      onChooseStop={() => onChooseStop(place)}
                      onDragEnd={() => { setDraggingId(null); setDropTargetId(null); }}
                      onDragOver={() => { if (canReorder) setDropTargetId(place.id); }}
                      onDragStart={() => setDraggingId(place.id)}
                      onDrop={() => { if (draggingId) reorderPlace(draggingId, placeIndex); setDraggingId(null); setDropTargetId(null); }}
                      onMoveDown={() => movePlace(place.id, 1)}
                      onMoveUp={() => movePlace(place.id, -1)}
                      onEdit={() => onEditPlace(place)}
                      onRemove={() => onRemovePlace(place.id)}
                      onSelect={onSelectPlace}
                      onToggleSaved={onToggleSaved}
                      place={place}
                      selected={selectedId === place.id}
                    />
                  ) : (
                    <button className="day-stay" onClick={() => dayHotel && onEditHotel(dayHotel)} type="button"><span className="day-stop-number"><BedDouble size={13} /></span><span className="day-stay-copy"><small>Staying at</small><strong>{stop.name}</strong></span><Pencil size={14} aria-hidden="true" /></button>
                  )}
                  {direct && !editingHere ? (
                    <TransitRideCard plan={direct} removing={removingTransitId === direct.id} onEdit={() => setTransitDraft({ fromId: stop.id, toId: direct.to.id, plan: direct })} onRemove={() => void removeTransitRide(direct.id)} />
                  ) : null}
                  {leg && !editingHere && !direct && next ? (
                    <button className="transit-gap" onClick={() => setTransitDraft({ fromId: stop.id, toId: next.id, plan: null })} type="button"><TramFront size={15} /><span className="transit-gap-label">Transit to {next.name}</span><span className="transit-gap-commute">Commute to {next.name}</span></button>
                  ) : null}
                  {leg && !editingHere ? leg.other.map((plan) => (
                    <TransitRideCard key={plan.id} plan={plan} removing={removingTransitId === plan.id} onEdit={() => setTransitDraft({ fromId: plan.from.id, toId: plan.to.id, plan })} onRemove={() => void removeTransitRide(plan.id)} />
                  )) : null}
                  {editingHere ? renderTransitEditor() : null}
                </Fragment>
              );
            })}
            {leftoverPlans.length ? (
              <section aria-label="Other saved rides">
                <h3 className="day-other-rides">Other saved rides</h3>
                {leftoverPlans.map((plan) => transitDraft?.plan?.id === plan.id ? (
                  <Fragment key={plan.id}>{renderTransitEditor()}</Fragment>
                ) : (
                  <TransitRideCard key={plan.id} plan={plan} removing={removingTransitId === plan.id} onEdit={() => setTransitDraft({ fromId: plan.from.id, toId: plan.to.id, plan })} onRemove={() => void removeTransitRide(plan.id)} />
                ))}
              </section>
            ) : null}
            {!dayPlaces.length && !dayHotel ? <p className="day-empty">{query.trim() ? "No matching places this day." : "No places planned for this day yet."}</p> : null}
            {transitError ? <p className="form-error" role="alert">{transitError}</p> : null}
          </div>
          {dayFlights.length ? (
            <div className="day-logistics">
              {dayFlights.length ? (
                <div className="flight-list" aria-label="Flights for this day">
                  {dayFlights.map(({ flight, moment }) => (
                    <button className="flight-strip" key={`${flight.id}-${moment}`} onClick={() => onEditFlight(flight)} type="button">
                      <span className="flight-strip-icon"><JourneyIcon mode={journeyModeOf(flight)} /></span>
                      <span className="flight-strip-route"><small>{moment === "departing" ? "Departs today" : "Arrives today"} · {[flight.airline, flight.flightNumber].filter(Boolean).join(" · ") || journeyModeOf(flight)}</small><strong>{flight.departureAirport}<ArrowRight size={14} />{flight.arrivalAirport}</strong></span>
                      <span className="flight-strip-times"><strong>{flight.departureTime} <span>→</span> {flight.arrivalTime}</strong><small>{flight.plannedDate === flight.arrivalDate ? "Same day" : `Arrives ${formatDayHeading(flight.arrivalDate).date}`}</small></span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}
      {!searching && !currentDate && hasUnplannedPage ? (
        <section className="day-section unplanned-section">
          <div className="day-place-list">
            {dayPlaces.map((place) => {
              return (
                <DayPlaceRow
                  canMoveDown={false}
                  canMoveUp={false}
                  canReorder={false}
                  cities={cities}
                  dragging={false}
                  dropTarget={false}
                  key={place.id}
                  choicePending={choicePending}
                  onChooseStop={() => onChooseStop(place)}
                  onDragEnd={() => undefined}
                  onDragOver={() => undefined}
                  onDragStart={() => undefined}
                  onDrop={() => undefined}
                  onMoveDown={() => undefined}
                  onMoveUp={() => undefined}
                  onEdit={() => onEditPlace(place)}
                  onRemove={() => onRemovePlace(place.id)}
                  onSelect={onSelectPlace}
                  onToggleSaved={onToggleSaved}
                  place={place}
                  selected={selectedId === place.id}
                />
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function DayPlaceRow({
  canMoveDown,
  canMoveUp,
  canReorder,
  choicePending,
  cities,
  dragging,
  dropTarget,
  number,
  onDragEnd,
  onDragOver,
  onDragStart,
  onDrop,
  onChooseStop,
  onEdit,
  onMoveDown,
  onMoveUp,
  onRemove,
  onSelect,
  onToggleSaved,
  place,
  selected,
}: {
  canMoveDown: boolean;
  canMoveUp: boolean;
  canReorder: boolean;
  choicePending: boolean;
  cities: CityStop[];
  dragging: boolean;
  dropTarget: boolean;
  number?: number;
  onDragEnd: () => void;
  onDragOver: () => void;
  onDragStart: () => void;
  onDrop: () => void;
  onChooseStop: () => void;
  onEdit: () => void;
  onMoveDown: () => void;
  onMoveUp: () => void;
  onRemove: () => void;
  onSelect: (placeId: string) => void;
  onToggleSaved: (placeId: string) => void;
  place: Place;
  selected: boolean;
}) {
  const cityName = place.cityId ? cities.find((city) => city.id === place.cityId)?.name : null;
  const area = placeArea(place) || cityName;
  const Icon = categoryIcons[place.category] ?? MapPin;
  const choiceGroup = place.dayStopType === "pick-one" ? place.dayChoiceGroup : null;

  return (
    <article
      className={`day-stop${selected ? " selected" : ""}${canReorder ? " reorderable" : ""}${dragging ? " dragging" : ""}${dropTarget ? " drop-target" : ""}`}
      draggable={canReorder}
      id={`place-${place.id}`}
      onDragEnd={onDragEnd}
      onDragOver={(event) => { if (!canReorder) return; event.preventDefault(); onDragOver(); }}
      onDragStart={onDragStart}
      onDrop={(event) => { if (!canReorder) return; event.preventDefault(); onDrop(); }}
      onClick={() => onSelect(place.id)}
      onKeyDown={(event) => {
        if (event.currentTarget !== event.target) return;
        if (event.key === "Enter" || event.key === " ") onSelect(place.id);
      }}
      tabIndex={0}
      aria-current={selected || undefined}
      aria-label={`Show ${place.name} on the map`}
      title={place.addedBy ? `Added by ${place.addedBy}` : undefined}
    >
      <span className="day-stop-number" aria-hidden={number === undefined}>{number ?? "·"}</span>
      <PlaceTile category={place.category} icon={Icon} />
      <div className="day-stop-copy">
        <h2>{place.name}</h2>
        <p className="day-stop-meta">
          <span className={`day-stop-category ${categoryClass(place.category)}`}><Icon size={11} aria-hidden="true" />{place.category}</span>
          {area ? <span>{area}</span> : null}
          {place.plannedDate && !choiceGroup ? <span>{place.dayStopType === "optional" ? "Optional" : "Must do"}</span> : null}
          {place.plannedDate && place.fsqPlaceId && place.category !== "Transit" ? <PlaceHours date={place.plannedDate} placeId={place.fsqPlaceId} placeName={place.name} /> : null}
          {place.sourceUrl ? <a href={place.sourceUrl} onClick={(event) => event.stopPropagation()} target="_blank" rel="noreferrer">Source <ExternalLink size={11} /></a> : null}
        </p>
        {choiceGroup ? (
          <div className="day-stop-choice">
            <span>Pick one · {choiceGroup}</span>
            <ChoiceVoteButton placeId={place.id} placeName={place.name} />
            <button aria-pressed={Boolean(place.dayChoiceSelected)} aria-label={`Choose ${place.name} for ${choiceGroup}`} disabled={choicePending} onClick={(event) => { event.stopPropagation(); onChooseStop(); }} type="button">
              {place.dayChoiceSelected ? "Chosen" : "Choose"}
            </button>
          </div>
        ) : null}
        {place.note ? <p className="day-stop-note">{place.note}</p> : null}
      </div>
      <PlaceActions place={place} onEdit={onEdit} onToggleSaved={() => onToggleSaved(place.id)} onRemove={onRemove}
        onMoveUp={canReorder ? onMoveUp : undefined} onMoveDown={canReorder ? onMoveDown : undefined}
        first={!canMoveUp} last={!canMoveDown} />
    </article>
  );
}

/**
 * A short "where" for a stop. Some providers put the street in the
 * neighbourhood field, so fall back to the district from the address.
 */
function placeArea(place: Place) {
  const parts = place.address.split(",").map((part) => part.trim()).filter(Boolean);
  const hood = place.neighborhood.trim();
  if (hood && !parts[0]?.toLowerCase().includes(hood.toLowerCase())) return hood;
  return parts.length >= 3 ? parts[parts.length - 3] : hood;
}

function PlaceActions({ place, onEdit, onToggleSaved, onRemove, onMoveUp, onMoveDown, first, last }: {
  place: Place;
  onEdit: () => void;
  onToggleSaved: () => void;
  onRemove: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  first?: boolean;
  last?: boolean;
}) {
  return (
    <div className="place-row-controls" onClick={(event) => event.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><button className="place-menu-trigger" aria-label={`Options for ${place.name}`} type="button"><MoreHorizontal size={20} /></button></DropdownMenuTrigger>
        <DropdownMenuContent className="planner-menu" align="end" updatePositionStrategy="always">
          <DropdownMenuItem onSelect={onEdit}><Pencil size={16} /> Edit place & day</DropdownMenuItem>
          <DropdownMenuItem asChild><a href={buildGoogleMapsPlaceUrl(place)} target="_blank" rel="noreferrer"><MapPin size={16} /> Open in Google Maps</a></DropdownMenuItem>
          {onMoveUp ? <DropdownMenuItem disabled={first} onSelect={(event) => { event.preventDefault(); onMoveUp(); }}><ChevronUp size={16} /> Move earlier</DropdownMenuItem> : null}
          {onMoveDown ? <DropdownMenuItem disabled={last} onSelect={(event) => { event.preventDefault(); onMoveDown(); }}><ChevronDown size={16} /> Move later</DropdownMenuItem> : null}
          <DropdownMenuItem onSelect={onToggleSaved}><Bookmark size={16} /> {place.saved ? "Unsave place" : "Save place"}</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={onRemove}><Trash2 size={16} /> Remove place</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function NoteComposer({ onAdd }: { onAdd: (note: string) => void }) {
  const [note, setNote] = useState("");

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = note.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setNote("");
  }

  return (
    <form className="note-composer" onSubmit={submit}>
      <FileText size={14} />
      <input value={note} onChange={(event) => setNote(event.target.value)} aria-label="Day note" placeholder="Add a note for this day" maxLength={500} />
      <button type="submit">Add</button>
    </form>
  );
}

function DayNoteRow({
  note,
  onRemove,
  onUpdate,
}: {
  note: DayNote;
  onRemove: (noteId: string) => void;
  onUpdate: (noteId: string, note: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(note.note);

  function save() {
    const trimmed = value.trim();
    if (!trimmed) return;
    onUpdate(note.id, trimmed);
    setEditing(false);
  }

  return (
    <div className="day-note">
      {editing ? (
        <>
          <textarea value={value} onChange={(event) => setValue(event.target.value)} maxLength={500} rows={2} />
          <button onClick={save} type="button">Save</button>
        </>
      ) : (
        <>
          <p>{note.note}</p>
          <button onClick={() => setEditing(true)} type="button">Edit</button>
        </>
      )}
      <button aria-label="Delete note" onClick={() => onRemove(note.id)} type="button"><Trash2 size={13} /></button>
    </div>
  );
}
