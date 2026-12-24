import type { TravelerPreferences } from "@/lib/preferences";
import type { ChoiceVotes } from "@/lib/votes";
import type { BookingDetailsMap } from "@/lib/booking-details";
import type { TripGuardView } from "@/lib/tripguard/view";
import type { TripInbox } from "@/lib/inbound/store";
export const PLACE_CATEGORIES = [
  "Eat",
  "Drink",
  "See",
  "Shop",
  "Stay",
  "Transit",
  "Other",
] as const;

export type PlaceCategory = (typeof PLACE_CATEGORIES)[number];

export const DAY_STOP_TYPES = ["must-do", "optional", "pick-one"] as const;
export type DayStopType = (typeof DAY_STOP_TYPES)[number];

export function categoryClass(category: PlaceCategory | "All") {
  return `category-${category.toLowerCase()}`;
}

export function isPersistedTripId(id: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}
export type TravelMode = "walking" | "cycling" | "driving";

export type PlacePhoto = {
  url: string;
  width: number;
  height: number;
  alt: string;
  credit: string;
};

export type Place = {
  id: string;
  fsqPlaceId: string;
  cityId?: string | null;
  name: string;
  address: string;
  neighborhood: string;
  category: PlaceCategory;
  note: string;
  sourceUrl?: string;
  coordinates: [longitude: number, latitude: number];
  saved: boolean;
  plannedDate?: string | null;
  daySortOrder?: number;
  dayStopType?: DayStopType;
  dayChoiceGroup?: string | null;
  dayChoiceSelected?: boolean;
  addedBy: string;
};

export type CityStop = {
  id: string;
  name: string;
  country: string;
  startDate?: string | null;
  endDate?: string | null;
  sortOrder: number;
};

export type DayNote = {
  id: string;
  cityId?: string | null;
  plannedDate: string;
  note: string;
  sortOrder: number;
  addedBy: string;
};

export type JourneyMode = "flight" | "train" | "bus";

export type Flight = {
  id: string;
  mode?: JourneyMode;
  plannedDate: string;
  arrivalDate: string;
  airline: string;
  flightNumber: string;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: string;
  arrivalTime: string;
};

export const HOTEL_STAY_STATUSES = ["shortlisted", "planned", "booked"] as const;
export type HotelStayStatus = (typeof HOTEL_STAY_STATUSES)[number];

export type HotelStay = {
  id: string;
  cityId?: string | null;
  name: string;
  address: string;
  coordinates: [longitude: number, latitude: number];
  /** Check-in date. */
  startDate: string;
  /** Check-out date. Nights are the days between check-in and check-out. */
  endDate: string;
  status?: HotelStayStatus;
  roomType?: string;
  guestCount?: number | null;
  rating?: number | null;
  reviewCount?: number | null;
  /** Full-stay price in cents, including taxes and fees when `priceIncludesTaxes` is true. */
  priceCents?: number | null;
  currency?: string | null;
  priceIncludesTaxes?: boolean;
  /** Local date-time at the property, `YYYY-MM-DDTHH:mm`. */
  cancellationDeadline?: string | null;
  timezone?: string | null;
  refundable?: boolean | null;
  sourceUrl?: string | null;
  /** Unverified credits or rewards, stored in cents and excluded from stay totals. */
  creditCents?: number | null;
};

export type RouteStop = {
  id: string;
  name: string;
  coordinates: [longitude: number, latitude: number];
};

export type TransitPlan = {
  id: string;
  plannedDate: string;
  from: RouteStop;
  to: RouteStop;
  departureTime: string;
  note: string;
};

export type AgendaItem = {
  id: string;
  plannedDate?: string | null;
  startTime?: string | null;
  placeId?: string | null;
  title: string;
  completed: boolean;
  sortOrder: number;
};

export type AgendaDayNote = {
  id: string;
  plannedDate: string;
  note: string;
};

export type TripAgenda = {
  brief: string;
  dayNotes: AgendaDayNote[];
  items: AgendaItem[];
};

export type Collaborator = {
  id?: string;
  name: string;
  email?: string | null;
  image?: string | null;
  /** Owners are the only members who may delete the trip. */
  role?: "owner" | "editor";
};

export type InviteKind = "email" | "share";

export type TripInvitationSummary = {
  id: string;
  kind: InviteKind;
  email?: string | null;
  role: "editor";
  expiresAt: string;
  invitedBy: string;
  createdAt: string;
};

export type Trip = {
  id: string;
  title: string;
  destination: string;
  country: string;
  dateLabel: string;
  startDate: string;
  endDate: string;
  cities: CityStop[];
  dayNotes: DayNote[];
  flights: Flight[];
  hotels: HotelStay[];
  /** Hotels-only budget in cents of `hotelBudgetCurrency`, when the planners have set one. */
  hotelBudgetCents?: number | null;
  hotelBudgetCurrency?: string | null;
  agenda: TripAgenda;
  /** Missing until someone opens Money; the workspace starts from the trip members. */
  finances?: TripFinances;
  transitPlans?: TransitPlan[];
  places: Place[];
  collaborators: Collaborator[];
  /** The trip's revision when it was read; missing for the demo and before the revision migration. */
  revision?: number;
  /** Each member's travel preferences, for the group panel and the assistant. */
  travelers?: TravelerPreferences[];
  /** Who backs each Pick one option, keyed by place id. */
  choiceVotes?: ChoiceVotes;
  /** Things the group agreed on, oldest first. */
  decisions?: TripDecision[];
  /** Confirmation codes, travellers and TripGuard settings per journey and hotel. */
  bookingDetails?: BookingDetailsMap;
  /** What TripGuard found and checked for this trip. */
  tripguard?: TripGuardView;
  /** The trip's forwarding address and booking emails waiting for review. */
  inbox?: TripInbox;
};

export type TripDecision = { id: string; text: string; createdBy: string; createdByName: string; createdAt: string };

export type TripViewer = {
  id: string;
  name: string;
  email?: string | null;
  image?: string | null;
};

export type PlaceSearchResult = Pick<
  Place,
  "fsqPlaceId" | "name" | "address" | "neighborhood" | "coordinates" | "category"
>;

/** How an expense is shared. Equal splits divide evenly; exact splits list each share in cents. */
export type ExpenseSplit =
  | { mode: "equal"; people: string[] }
  | { mode: "exact"; shares: Record<string, number> };

export type TripExpense = {
  id: string;
  title: string;
  amountCents: number;
  paidBy: string;
  split: ExpenseSplit;
  spentOn?: string | null;
  /** "payment" records one person paying another back; it settles balances but isn't spending. */
  kind?: "expense" | "payment";
  /** The currency it was paid in, when different from the trip's. */
  currency?: string | null;
  /** How many trip-currency units one unit of `currency` was worth. */
  rate?: number;
};

export type TripFinances = {
  currency: string;
  people: string[];
  expenses: TripExpense[];
};
