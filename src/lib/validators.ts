import { z } from "zod";
import { DAY_STOP_TYPES, PLACE_CATEGORIES } from "@/lib/types";

const optionalIsoDate = z.iso.date().optional().or(z.literal(""));

const tripDetailsFields = {
  title: z.string().trim().min(2).max(80),
  destination: z.string().trim().min(2).max(100),
  startDate: optionalIsoDate,
  endDate: optionalIsoDate,
};

function withOptionalReturnAfterStart<T extends z.ZodRawShape>(shape: T) {
  return z.object(shape).refine(
    (data) => {
      const dates = data as { startDate?: string; endDate?: string };
      if (!dates.startDate || !dates.endDate) return true;
      return dates.endDate >= dates.startDate;
    },
    {
      message: "The end date must be after the start date.",
      path: ["endDate"],
    },
  );
}

export const createTripSchema = withOptionalReturnAfterStart(tripDetailsFields);

export const updateTripSchema = withOptionalReturnAfterStart({
  tripId: z.string().uuid(),
  ...tripDetailsFields,
});

export const deleteTripSchema = z.object({ tripId: z.string().uuid() });

export const addPlaceSchema = z.object({
  tripId: z.string().uuid(),
  cityId: z.string().uuid().optional().or(z.literal("")),
  fsqPlaceId: z.string().min(1).max(255),
  name: z.string().trim().min(1).max(200),
  address: z.string().trim().max(300).default(""),
  neighborhood: z.string().trim().max(120).default(""),
  longitude: z.number().min(-180).max(180),
  latitude: z.number().min(-90).max(90),
  category: z.enum(PLACE_CATEGORIES),
  note: z.string().trim().max(500).default(""),
  sourceUrl: z.url().optional().or(z.literal("")),
  saved: z.boolean().default(true),
  plannedDate: z.iso.date().optional().or(z.literal("")),
  daySortOrder: z.number().int().min(0).optional(),
});

export const addTripCitySchema = withOptionalReturnAfterStart({
  tripId: z.string().uuid(),
  name: z.string().trim().min(2).max(100),
  country: z.string().trim().max(100).default(""),
  startDate: optionalIsoDate,
  endDate: optionalIsoDate,
});

export const updateTripCitySchema = withOptionalReturnAfterStart({
  tripId: z.string().uuid(),
  cityId: z.string().uuid(),
  name: z.string().trim().min(2).max(100),
  country: z.string().trim().max(100).default(""),
  startDate: optionalIsoDate,
  endDate: optionalIsoDate,
});

export const removeTripCitySchema = z.object({
  tripId: z.string().uuid(),
  cityId: z.string().uuid(),
});

export const updatePlaceSchema = z.object({
  tripId: z.string().uuid(),
  placeId: z.string().uuid(),
  saved: z.boolean(),
});

export const updatePlaceDetailsSchema = z.object({
  tripId: z.string().uuid(),
  placeId: z.string().uuid(),
  cityId: z.string().uuid().optional().or(z.literal("")),
  name: z.string().trim().min(1).max(200),
  address: z.string().trim().max(300).default(""),
  neighborhood: z.string().trim().max(120).default(""),
  category: z.enum(PLACE_CATEGORIES),
  note: z.string().trim().max(500).default(""),
  sourceUrl: z.url().optional().or(z.literal("")),
  plannedDate: z.iso.date().optional().or(z.literal("")),
  daySortOrder: z.number().int().min(0).optional(),
  dayStopType: z.enum(DAY_STOP_TYPES).optional(),
  dayChoiceGroup: z.string().trim().max(80).optional(),
}).refine((data) => data.dayStopType !== "pick-one" || Boolean(data.plannedDate && data.dayChoiceGroup), {
  path: ["dayChoiceGroup"],
  message: "Choose a day and enter a group name for this stop.",
});

export const chooseDayStopSchema = z.object({
  tripId: z.string().uuid(),
  placeId: z.string().uuid(),
  plannedDate: z.iso.date(),
  dayChoiceGroup: z.string().trim().min(1).max(80),
  selected: z.boolean(),
});

export const updatePlacePlanningSchema = z.object({
  tripId: z.string().uuid(),
  placeId: z.string().uuid(),
  cityId: z.string().uuid().optional().or(z.literal("")),
  plannedDate: z.iso.date().optional().or(z.literal("")),
  daySortOrder: z.number().int().min(0).optional(),
});

export const reorderDayPlacesSchema = z.object({
  tripId: z.string().uuid(),
  plannedDate: z.iso.date(),
  placeIds: z.array(z.string().uuid()).min(1).max(100).refine((ids) => new Set(ids).size === ids.length, {
    message: "Each place can only appear once in the itinerary order.",
  }),
});

export const removePlaceSchema = z.object({
  tripId: z.string().uuid(),
  placeId: z.string().uuid(),
});

export const addDayNoteSchema = z.object({
  tripId: z.string().uuid(),
  cityId: z.string().uuid().optional().or(z.literal("")),
  plannedDate: z.iso.date(),
  note: z.string().trim().min(1).max(500),
});

export const updateDayNoteSchema = z.object({
  tripId: z.string().uuid(),
  noteId: z.string().uuid(),
  cityId: z.string().uuid().optional().or(z.literal("")),
  plannedDate: z.iso.date(),
  note: z.string().trim().min(1).max(500),
});

export const removeDayNoteSchema = z.object({
  tripId: z.string().uuid(),
  noteId: z.string().uuid(),
});

const optionalAgendaDate = z.iso.date().optional().or(z.literal(""));
const optionalAgendaTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional().or(z.literal(""));
const flightTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const journeyEndpoint = z.string().trim().min(2).max(80);

const flightFields = {
  tripId: z.string().uuid(),
  mode: z.enum(["flight", "train", "bus"]).default("flight"),
  plannedDate: z.iso.date(),
  arrivalDate: z.iso.date(),
  airline: z.string().trim().max(80).default(""),
  flightNumber: z.string().trim().max(20).default(""),
  departureAirport: journeyEndpoint,
  arrivalAirport: journeyEndpoint,
  departureTime: flightTime,
  arrivalTime: flightTime,
};

function refineJourney(journey: { mode: "flight" | "train" | "bus"; departureAirport: string; arrivalAirport: string }, context: z.RefinementCtx) {
  if (journey.mode !== "flight") return;
  for (const field of ["departureAirport", "arrivalAirport"] as const) {
    if (!/^[A-Za-z]{3}$/.test(journey[field])) {
      context.addIssue({ code: "custom", path: [field], message: "Use a three-letter airport code." });
    }
  }
}

function normalizeJourney<T extends { mode: "flight" | "train" | "bus"; departureAirport: string; arrivalAirport: string }>(journey: T) {
  return journey.mode === "flight"
    ? { ...journey, departureAirport: journey.departureAirport.toUpperCase(), arrivalAirport: journey.arrivalAirport.toUpperCase() }
    : journey;
}

export const addFlightSchema = z.object(flightFields).superRefine(refineJourney).transform(normalizeJourney);

export const updateFlightSchema = z.object({
  ...flightFields,
  flightId: z.string().uuid(),
}).superRefine(refineJourney).transform(normalizeJourney);

export const removeFlightSchema = z.object({
  tripId: z.string().uuid(),
  flightId: z.string().uuid(),
});

const hotelStayFields = {
  tripId: z.string().uuid(),
  cityId: z.string().uuid().optional().or(z.literal("")),
  name: z.string().trim().min(2).max(160),
  address: z.string().trim().max(300).default(""),
  longitude: z.number().min(-180).max(180),
  latitude: z.number().min(-90).max(90),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  status: z.enum(["shortlisted", "planned", "booked"]).optional(),
  roomType: z.string().trim().max(120).optional(),
  guestCount: z.number().int().min(1).max(20).nullable().optional(),
  rating: z.number().min(0).max(10).nullable().optional(),
  reviewCount: z.number().int().min(0).max(1_000_000).nullable().optional(),
  priceCents: z.number().int().min(0).max(100_000_000).nullable().optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).nullable().optional(),
  priceIncludesTaxes: z.boolean().optional(),
  cancellationDeadline: z.string().trim().max(32).nullable().optional(),
  timezone: z.string().trim().max(80).nullable().optional(),
  refundable: z.boolean().nullable().optional(),
  sourceUrl: z.string().trim().max(500).nullable().optional(),
  creditCents: z.number().int().min(0).max(100_000_000).nullable().optional(),
};

export const addHotelStaySchema = z.object(hotelStayFields).refine((stay) => stay.endDate >= stay.startDate, {
  message: "Check-out must be on or after check-in.",
  path: ["endDate"],
});

export const updateHotelStaySchema = addHotelStaySchema.extend({ hotelId: z.string().uuid() });

export const removeHotelStaySchema = z.object({ tripId: z.string().uuid(), hotelId: z.string().uuid() });

export const selectHotelStaySchema = z.object({
  tripId: z.string().uuid(),
  hotelId: z.string().uuid(),
  selected: z.boolean(),
});

export const saveHotelBudgetSchema = z.object({
  tripId: z.string().uuid(),
  hotelBudgetCents: z.number().int().min(0).max(100_000_000).nullable(),
  hotelBudgetCurrency: z.string().regex(/^[A-Z]{3}$/),
});

export const updateAgendaBriefSchema = z.object({
  tripId: z.string().uuid(),
  brief: z.string().trim().max(20000),
});

export const saveAgendaDayNoteSchema = z.object({
  tripId: z.string().uuid(),
  plannedDate: z.iso.date(),
  note: z.string().trim().max(2000),
});

export const addAgendaItemSchema = z.object({
  tripId: z.string().uuid(),
  plannedDate: optionalAgendaDate,
  startTime: optionalAgendaTime,
  placeId: z.string().uuid().optional().or(z.literal("")),
  title: z.string().trim().min(1).max(160),
});

export const updateAgendaItemSchema = addAgendaItemSchema.extend({
  itemId: z.string().uuid(),
  completed: z.boolean(),
});

export const removeAgendaItemSchema = z.object({
  tripId: z.string().uuid(),
  itemId: z.string().uuid(),
});

export const directionsSchema = z.object({
  coordinates: z
    .array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]))
    .min(2)
    .max(12),
  mode: z.enum(["walking", "cycling", "driving"]),
});

const coordinateField = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);

const transitWhen = {
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  departureTime: z.union([z.literal(""), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)]),
};

export const transitOptionsSchema = z.union([
  z.object({
    source: z.literal("fernbus"),
    region: z.enum(["eu", "us"]),
    from: z.string().trim().min(1).max(100),
    to: z.string().trim().min(1).max(100),
    ...transitWhen,
  }),
  z.object({
    from: coordinateField,
    to: coordinateField,
    ...transitWhen,
  }),
]);

const tripIdField = { tripId: z.string().uuid() };
export const inviteTokenSchema = z.string().trim().min(20).max(160);

export const createEmailInviteSchema = z.object({
  tripId: z.string().uuid(),
  email: z.email().toLowerCase(),
});

export const createShareInviteSchema = z.object(tripIdField);

export const revokeInviteSchema = z.object({
  tripId: z.string().uuid(),
  invitationId: z.string().uuid(),
});

export const inviteSchema = createEmailInviteSchema;

export const signInSchema = z.object({
  email: z.email("Enter a valid email.").toLowerCase(),
  password: z.string().min(1, "Enter your password."),
});

export const signUpSchema = z
  .object({
    name: z.string().trim().min(2, "Enter your name.").max(80),
    email: z.email("Enter a valid email.").toLowerCase(),
    password: z.string().min(8, "Use at least 8 characters."),
    confirmPassword: z.string().min(1, "Confirm your password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const accountNameSchema = z.object({
  name: z.string().trim().min(2, "Enter your name.").max(80),
});

const transitStopSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().trim().min(1).max(200),
  coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
});

export const saveTransitPlanSchema = z.object({
  tripId: z.string().uuid(),
  id: z.string().uuid().optional(),
  plannedDate: z.iso.date(),
  from: transitStopSchema,
  to: transitStopSchema,
  departureTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).or(z.literal("")),
  note: z.string().trim().max(500),
}).refine((plan) => plan.from.id !== plan.to.id, { message: "Choose a different destination.", path: ["to"] });

export const removeTransitPlanSchema = z.object({ tripId: z.string().uuid(), id: z.string().uuid() });

const financePerson = z.string().trim().min(1).max(40);
const expenseSplitSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("equal"), people: z.array(financePerson).min(1).max(30) }),
  z.object({ mode: z.literal("exact"), shares: z.record(financePerson, z.number().int().min(0).max(100_000_000)) }),
]);

export const saveFinanceSettingsSchema = z.object({
  tripId: z.string().uuid(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  people: z.array(financePerson).max(30),
});

const expenseFields = z.object({
  tripId: z.string().uuid(),
  title: z.string().trim().min(1).max(80),
  amountCents: z.number().int().min(1).max(100_000_000),
  paidBy: financePerson,
  split: expenseSplitSchema,
  spentOn: optionalIsoDate,
  kind: z.enum(["expense", "payment"]).default("expense"),
  currency: z.string().regex(/^[A-Z]{3}$/).nullable().optional(),
  rate: z.number().positive().max(1_000_000).default(1),
});

const exactSharesAddUp = (expense: z.infer<typeof expenseFields>) =>
  expense.split.mode === "equal" || Object.values(expense.split.shares).reduce((sum, cents) => sum + cents, 0) === expense.amountCents;
const sharesMessage = { message: "Custom shares must add up to the total.", path: ["split"] };

export const addExpenseSchema = expenseFields.refine(exactSharesAddUp, sharesMessage);
export const updateExpenseSchema = expenseFields.extend({ expenseId: z.string().uuid() }).refine(exactSharesAddUp, sharesMessage);
export const removeExpenseSchema = z.object({ tripId: z.string().uuid(), expenseId: z.string().uuid() });
