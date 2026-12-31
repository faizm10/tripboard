import { sql } from "drizzle-orm";
import type { RegularHours } from "@/lib/day-context";
import { DAY_STOP_TYPES, type ExpenseSplit, type RouteStop } from "@/lib/types";
import {
  boolean,
  check,
  date,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const memberRole = pgEnum("member_role", ["owner", "editor"]);
export const invitationKind = pgEnum("invitation_kind", ["email", "share"]);
export const adminAuditAction = pgEnum("admin_audit_action", ["suspend", "restore"]);

export const adminAuditLogs = pgTable(
  "admin_audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    action: adminAuditAction("action").notNull(),
    actorUserId: text("actor_user_id").notNull(),
    actorEmail: text("actor_email").notNull(),
    targetUserId: text("target_user_id").notNull(),
    reason: text("reason").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("admin_audit_target_idx").on(table.targetUserId), index("admin_audit_created_idx").on(table.createdAt)],
);

export const trips = pgTable(
  "trips",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: text("owner_id").notNull(),
    title: text("title").notNull(),
    destination: text("destination").notNull(),
    startDate: date("start_date"),
    endDate: date("end_date"),
    hotelBudgetCents: integer("hotel_budget_cents"),
    hotelBudgetCurrency: text("hotel_budget_currency"),
    /** Goes up by one on every saved change, so open boards can tell cheaply that something moved. */
    revision: integer("revision").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("trips_owner_idx").on(table.ownerId)],
);

export const tripMembers = pgTable(
  "trip_members",
  {
    tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    role: memberRole("role").notNull().default("editor"),
    displayName: text("display_name").notNull().default("Traveller"),
    image: text("image"),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("trip_members_unique").on(table.tripId, table.userId),
    index("trip_members_user_idx").on(table.userId),
  ],
);

export const tripInvitations = pgTable(
  "trip_invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
    kind: invitationKind("kind").notNull().default("email"),
    email: text("email"),
    tokenHash: text("token_hash").notNull().unique(),
    role: memberRole("role").notNull().default("editor"),
    invitedBy: text("invited_by").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: text("revoked_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("trip_invitations_trip_idx").on(table.tripId)],
);

export const tripInvitationAcceptances = pgTable(
  "trip_invitation_acceptances",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invitationId: uuid("invitation_id").notNull().references(() => tripInvitations.id, { onDelete: "cascade" }),
    tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("trip_invitation_acceptances_unique").on(table.invitationId, table.userId),
    index("trip_invitation_acceptances_trip_idx").on(table.tripId),
    index("trip_invitation_acceptances_user_idx").on(table.userId),
  ],
);

export const tripCities = pgTable(
  "trip_cities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    country: text("country").notNull().default(""),
    startDate: date("start_date"),
    endDate: date("end_date"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("trip_cities_trip_sort_unique").on(table.tripId, table.sortOrder),
  ],
);

export const tripPlaces = pgTable(
  "trip_places",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
    cityId: uuid("city_id").references(() => tripCities.id, { onDelete: "set null" }),
    fsqPlaceId: text("fsq_place_id").notNull(),
    name: text("name").notNull().default("Saved place"),
    address: text("address").notNull().default(""),
    neighborhood: text("neighborhood").notNull().default(""),
    longitude: doublePrecision("longitude").notNull().default(0),
    latitude: doublePrecision("latitude").notNull().default(0),
    category: text("category").notNull(),
    note: text("note").notNull().default(""),
    sourceUrl: text("source_url"),
    saved: boolean("saved").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    plannedDate: date("planned_date"),
    daySortOrder: integer("day_sort_order").notNull().default(0),
    dayStopType: text("day_stop_type", { enum: DAY_STOP_TYPES }).notNull().default("must-do"),
    dayChoiceGroup: text("day_choice_group"),
    dayChoiceSelected: boolean("day_choice_selected").notNull().default(false),
    addedBy: text("added_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("trip_places_provider_day_unique").on(table.tripId, table.fsqPlaceId, table.plannedDate).nullsNotDistinct(),
    index("trip_places_trip_sort_idx").on(table.tripId, table.sortOrder),
    index("trip_places_day_idx").on(table.tripId, table.plannedDate, table.daySortOrder),
    index("trip_places_city_idx").on(table.cityId),
    check("trip_places_valid_day_choice", sql`(
      (${table.dayStopType} = 'pick-one' AND ${table.plannedDate} IS NOT NULL AND ${table.dayChoiceGroup} IS NOT NULL AND length(trim(${table.dayChoiceGroup})) > 0)
      OR (${table.dayStopType} IN ('must-do', 'optional') AND ${table.dayChoiceGroup} IS NULL AND NOT ${table.dayChoiceSelected})
    ) AND (${table.plannedDate} IS NOT NULL OR ${table.dayStopType} = 'must-do')`),
    uniqueIndex("trip_places_one_day_choice").on(table.tripId, table.plannedDate, table.dayChoiceGroup).where(sql`${table.dayChoiceSelected}`),
  ],
);

export const tripDayNotes = pgTable(
  "trip_day_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
    cityId: uuid("city_id").references(() => tripCities.id, { onDelete: "set null" }),
    plannedDate: date("planned_date").notNull(),
    note: text("note").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    addedBy: text("added_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("trip_day_notes_day_idx").on(table.tripId, table.plannedDate, table.sortOrder),
    index("trip_day_notes_city_idx").on(table.cityId),
  ],
);

export const tripFlights = pgTable(
  "trip_flights",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
    plannedDate: date("planned_date").notNull(),
    arrivalDate: date("arrival_date").notNull(),
    mode: text("mode").notNull().default("flight"),
    airline: text("airline").notNull().default(""),
    flightNumber: text("flight_number").notNull().default(""),
    departureAirport: text("departure_airport").notNull(),
    arrivalAirport: text("arrival_airport").notNull(),
    departureTime: text("departure_time").notNull(),
    arrivalTime: text("arrival_time").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("trip_flights_trip_date_idx").on(table.tripId, table.plannedDate, table.departureTime)],
);

export const tripHotels = pgTable(
  "trip_hotels",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
    cityId: uuid("city_id").references(() => tripCities.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    address: text("address").notNull().default(""),
    longitude: doublePrecision("longitude").notNull(),
    latitude: doublePrecision("latitude").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    status: text("status").notNull().default("planned"),
    roomType: text("room_type").notNull().default(""),
    guestCount: integer("guest_count"),
    rating: doublePrecision("rating"),
    reviewCount: integer("review_count"),
    priceCents: integer("price_cents"),
    currency: text("currency"),
    priceIncludesTaxes: boolean("price_includes_taxes").notNull().default(true),
    cancellationDeadline: text("cancellation_deadline"),
    timezone: text("timezone"),
    refundable: boolean("refundable"),
    sourceUrl: text("source_url"),
    creditCents: integer("credit_cents"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("trip_hotels_trip_dates_idx").on(table.tripId, table.startDate, table.endDate), index("trip_hotels_city_idx").on(table.cityId)],
);

export const tripAgendas = pgTable(
  "trip_agendas",
  {
    tripId: uuid("trip_id").primaryKey().references(() => trips.id, { onDelete: "cascade" }),
    brief: text("brief").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const tripAgendaDayNotes = pgTable(
  "trip_agenda_day_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
    plannedDate: date("planned_date").notNull(),
    note: text("note").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("trip_agenda_day_notes_trip_date_unique").on(table.tripId, table.plannedDate),
    index("trip_agenda_day_notes_trip_date_idx").on(table.tripId, table.plannedDate),
  ],
);

export const tripAgendaItems = pgTable(
  "trip_agenda_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
    plannedDate: date("planned_date"),
    startTime: text("start_time"),
    placeId: uuid("place_id").references(() => tripPlaces.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    completed: boolean("completed").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("trip_agenda_items_trip_date_idx").on(table.tripId, table.plannedDate, table.sortOrder),
    index("trip_agenda_items_place_idx").on(table.placeId),
  ],
);

export const tripTransitPlans = pgTable("trip_transit_plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
  plannedDate: date("planned_date").notNull(),
  from: jsonb("from_stop").$type<RouteStop>().notNull(),
  to: jsonb("to_stop").$type<RouteStop>().notNull(),
  departureTime: text("departure_time").notNull().default(""),
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("trip_transit_plans_day_idx").on(table.tripId, table.plannedDate)]);

/** Trip-wide money settings: the currency and everyone splitting costs, including people without an account. */
export const tripFinances = pgTable("trip_finances", {
  tripId: uuid("trip_id").primaryKey().references(() => trips.id, { onDelete: "cascade" }),
  currency: text("currency").notNull().default("USD"),
  people: jsonb("people").$type<string[]>().notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const tripExpenses = pgTable("trip_expenses", {
  id: uuid("id").primaryKey().defaultRandom(),
  tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  amountCents: integer("amount_cents").notNull(),
  paidBy: text("paid_by").notNull(),
  split: jsonb("split").$type<ExpenseSplit>().notNull(),
  spentOn: date("spent_on"),
  kind: text("kind").notNull().default("expense"),
  currency: text("currency"),
  rate: doublePrecision("rate").notNull().default(1),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("trip_expenses_trip_idx").on(table.tripId, table.createdAt)]);

/** A short, human-readable line per change, so collaborators can see what moved and refresh. */
export const tripActivity = pgTable("trip_activity", {
  id: uuid("id").primaryKey().defaultRandom(),
  tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
  actorId: text("actor_id").notNull(),
  actorName: text("actor_name").notNull(),
  summary: text("summary").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("trip_activity_trip_created_idx").on(table.tripId, table.createdAt)]);

/** Per-user assistant preferences. A missing row means the defaults. */
export const assistantSettings = pgTable("assistant_settings", {
  userId: text("user_id").primaryKey(),
  saveConversations: boolean("save_conversations").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Each person's own AI provider keys, encrypted with AI_KEYS_SECRET. `key_hint` is the last four characters. */
export const assistantApiKeys = pgTable(
  "assistant_api_keys",
  {
    userId: text("user_id").notNull(),
    provider: text("provider").notNull(),
    encryptedKey: text("encrypted_key").notNull(),
    keyHint: text("key_hint").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.provider] })],
);

/** Saved assistant chats, only written while the user has saving turned on. */
export const assistantConversations = pgTable(
  "assistant_conversations",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("New chat"),
    messages: jsonb("messages").$type<unknown[]>().notNull(),
    messageCount: integer("message_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("assistant_conversations_user_updated_idx").on(table.userId, table.updatedAt),
    index("assistant_conversations_trip_user_idx").on(table.tripId, table.userId),
  ],
);

/** One row per assistant reply: counts only, never message content. */
export const assistantUsage = pgTable(
  "assistant_usage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    tripId: uuid("trip_id").references(() => trips.id, { onDelete: "set null" }),
    model: text("model").notNull().default(""),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("assistant_usage_user_created_idx").on(table.userId, table.createdAt)],
);

export const tripPlans = pgTable("trip_plans", {
  tripId: uuid("trip_id").primaryKey().references(() => trips.id, { onDelete: "cascade" }),
  revision: integer("revision").notNull().default(0),
  nodes: jsonb("nodes").notNull().default([]),
  applied: jsonb("applied").$type<string[]>().notNull().default([]),
});

export const planningConnections = pgTable("planning_connections", {
  tripId: uuid("trip_id").notNull(),
  userId: text("user_id").notNull(),
  tokenHash: text("token_hash").unique().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (table) => [
  primaryKey({columns: [table.tripId, table.userId]}),
  foreignKey({columns:[table.tripId, table.userId], foreignColumns:[tripMembers.tripId, tripMembers.userId]}).onDelete("cascade"),
]);

/** Each person's default travel preferences, used on a trip until they set trip-specific ones. */
export const travelerProfiles = pgTable("traveler_profiles", {
  userId: text("user_id").primaryKey(),
  preferences: jsonb("preferences").notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One member's preferences for one trip: diet, interests, pace, budget and when they can travel. */
export const tripPreferences = pgTable("trip_preferences", {
  tripId: uuid("trip_id").notNull(),
  userId: text("user_id").notNull(),
  preferences: jsonb("preferences").notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.tripId, table.userId] }),
  foreignKey({ columns: [table.tripId, table.userId], foreignColumns: [tripMembers.tripId, tripMembers.userId] }).onDelete("cascade"),
]);

/** One member backing one option in a Pick one group. Votes guide the choice; choosing stays a deliberate tap. */
export const tripChoiceVotes = pgTable("trip_choice_votes", {
  tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
  placeId: uuid("place_id").notNull().references(() => tripPlaces.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.placeId, table.userId] }),
  index("trip_choice_votes_trip_idx").on(table.tripId),
]);

/** Things the group has agreed on. The assistant treats them as settled and never plans against them. */
export const tripDecisions = pgTable("trip_decisions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  createdBy: text("created_by").notNull(),
  createdByName: text("created_by_name").notNull().default("Someone"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("trip_decisions_trip_idx").on(table.tripId, table.createdAt)]);

/** One agent run: what started it, which model answered, what each tool step did, and how it ended. No message content. */
export const agentRuns = pgTable("agent_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tripId: uuid("trip_id").references(() => trips.id, { onDelete: "cascade" }),
  userId: text("user_id"),
  task: text("task").notNull(),
  trigger: text("trigger").notNull(),
  status: text("status", { enum: ["running", "succeeded", "failed"] }).notNull().default("running"),
  model: text("model").notNull().default(""),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  steps: jsonb("steps").$type<unknown[]>().notNull().default([]),
  error: text("error"),
  workflowRunId: text("workflow_run_id"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (table) => [
  index("agent_runs_trip_started_idx").on(table.tripId, table.startedAt),
  index("agent_runs_task_started_idx").on(table.task, table.startedAt),
]);

/**
 * What TripGuard needs to know about a booking beyond the itinerary: the confirmation code, who is
 * travelling on it, where it came from, and whether to watch it. One row per journey or hotel stay.
 */
export const tripBookingDetails = pgTable("trip_booking_details", {
  tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["journey", "hotel"] }).notNull(),
  refId: uuid("ref_id").notNull(),
  confirmationCode: text("confirmation_code").notNull().default(""),
  travelerIds: jsonb("traveler_ids").$type<string[]>().notNull().default([]),
  source: text("source", { enum: ["manual", "paste", "email"] }).notNull().default("manual"),
  monitored: boolean("monitored").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.kind, table.refId] }),
  index("trip_booking_details_trip_idx").on(table.tripId),
]);

/** Something TripGuard watches for a trip: a journey's status, the weather where the group will be, or a country's advisory. */
export const tripguardMonitors = pgTable("tripguard_monitors", {
  id: uuid("id").primaryKey().defaultRandom(),
  tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["flight", "weather", "advisory"] }).notNull(),
  /** "journey:<id>", "city:<id>" or "country:<ISO>". */
  subjectKey: text("subject_key").notNull(),
  nextCheckAt: timestamp("next_check_at", { withTimezone: true }).notNull().defaultNow(),
  lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
  lastState: jsonb("last_state"),
  lastError: text("last_error"),
  activeUntil: timestamp("active_until", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("tripguard_monitors_subject_unique").on(table.tripId, table.kind, table.subjectKey),
  index("tripguard_monitors_due_idx").on(table.nextCheckAt),
]);

/** A problem TripGuard found. The fingerprint makes detection idempotent: the same problem is recorded and announced once. */
export const tripguardIncidents = pgTable("tripguard_incidents", {
  id: uuid("id").primaryKey().defaultRandom(),
  tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
  monitorId: uuid("monitor_id").references(() => tripguardMonitors.id, { onDelete: "set null" }),
  kind: text("kind").notNull(),
  severity: text("severity", { enum: ["info", "warning", "critical"] }).notNull(),
  fingerprint: text("fingerprint").notNull().unique(),
  title: text("title").notNull(),
  detail: text("detail").notNull().default(""),
  subjectKey: text("subject_key").notNull(),
  impact: jsonb("impact").notNull().default({}),
  status: text("status", { enum: ["open", "resolved", "dismissed"] }).notNull().default("open"),
  detectedAt: timestamp("detected_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
}, (table) => [index("tripguard_incidents_trip_idx").on(table.tripId, table.status, table.detectedAt)]);

/** How each person wants TripGuard to reach them. A missing row means email and push for warnings and worse. */
export const notificationSettings = pgTable("notification_settings", {
  userId: text("user_id").primaryKey(),
  email: boolean("email").notNull().default(true),
  push: boolean("push").notNull().default(true),
  minSeverity: text("min_severity", { enum: ["info", "warning", "critical"] }).notNull().default("warning"),
  dailyBrief: boolean("daily_brief").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One browser or installed app that accepted Web Push for a person. */
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull(),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("user_agent").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
}, (table) => [index("push_subscriptions_user_idx").on(table.userId)]);

/** One alert to one person on one channel. The unique key makes sending idempotent across overlapping runs. */
export const notificationDeliveries = pgTable("notification_deliveries", {
  id: uuid("id").primaryKey().defaultRandom(),
  incidentId: uuid("incident_id").notNull().references(() => tripguardIncidents.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  channel: text("channel", { enum: ["email", "push", "message"] }).notNull(),
  status: text("status", { enum: ["pending", "sent", "failed", "skipped"] }).notNull().default("pending"),
  error: text("error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("notification_deliveries_unique").on(table.incidentId, table.userId, table.channel)]);

/** A trip's private forwarding address: trip-<token>@INBOUND_EMAIL_DOMAIN. Rotating the token retires the old address. */
export const tripInboxes = pgTable("trip_inboxes", {
  tripId: uuid("trip_id").primaryKey().references(() => trips.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A booking email forwarded to a trip, what was read from it, and whether someone has reviewed it. */
export const inboundMessages = pgTable("inbound_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
  providerMessageId: text("provider_message_id").notNull().unique(),
  fromAddress: text("from_address").notNull(),
  subject: text("subject").notNull().default(""),
  status: text("status", { enum: ["received", "ready", "empty", "rejected", "failed", "imported", "dismissed"] }).notNull().default("received"),
  found: jsonb("found"),
  error: text("error"),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("inbound_messages_trip_idx").on(table.tripId, table.receivedAt)]);

/** Options TripGuard drafted for a disruption, and which one the group chose. Nothing changes until someone applies one. */
export const recoveryPlans = pgTable("recovery_plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  incidentId: uuid("incident_id").notNull().unique().references(() => tripguardIncidents.id, { onDelete: "cascade" }),
  tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["ready", "applied", "dismissed"] }).notNull().default("ready"),
  summary: text("summary").notNull().default(""),
  options: jsonb("options").notNull().default([]),
  baseRevision: integer("base_revision").notNull().default(0),
  appliedOptionId: text("applied_option_id"),
  decidedBy: text("decided_by"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("recovery_plans_trip_idx").on(table.tripId)]);

/** One morning brief per trip per local day. The primary key makes sending it idempotent. */
export const tripBriefs = pgTable("trip_briefs", {
  tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  recipients: integer("recipients").notNull().default(0),
}, (table) => [primaryKey({ columns: [table.tripId, table.date] })]);

/**
 * A person's iMessage link through Photon. It is pending until they text the assigned line (Photon's
 * shared lines can only message people who wrote first), then active with the space to reply in.
 */
export const messagingLinks = pgTable("messaging_links", {
  userId: text("user_id").primaryKey(),
  platform: text("platform", { enum: ["imessage"] }).notNull().default("imessage"),
  handle: text("handle").notNull().unique(),
  assignmentId: text("assignment_id").notNull(),
  assignedNumber: text("assigned_number").notNull(),
  status: text("status", { enum: ["pending", "active"] }).notNull().default("pending"),
  photonUserId: text("photon_user_id"),
  agentId: text("agent_id"),
  spaceId: text("space_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  activatedAt: timestamp("activated_at", { withTimezone: true }),
});

/**
 * Changes a connected app (Claude, ChatGPT and so on) drafted for a trip. Nothing on the trip moves
 * until a member applies the draft from the trip page.
 */
export const tripDrafts = pgTable("trip_drafts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tripId: uuid("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
  createdBy: text("created_by").notNull(),
  createdByName: text("created_by_name").notNull(),
  appName: text("app_name").notNull(),
  changes: jsonb("changes").notNull(),
  baseRevision: integer("base_revision").notNull().default(0),
  status: text("status", { enum: ["pending", "applied", "dismissed"] }).notNull().default("pending"),
  decidedBy: text("decided_by"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("trip_drafts_trip_status_idx").on(table.tripId, table.status)]);

/** Places a person's connected app found in the last day, so a draft can name one by id alone. */
export const connectedAppPlaces = pgTable("connected_app_places", {
  userId: text("user_id").notNull(),
  placeId: text("place_id").notNull(),
  place: jsonb("place").notNull(),
  foundAt: timestamp("found_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.userId, table.placeId] })]);

/** How often each person's connected apps called Tripboard in the current window, one row per limit. */
export const connectedAppLimits = pgTable("connected_app_limits", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull().defaultNow(),
  calls: integer("calls").notNull().default(0),
});

/**
 * A place's regular weekly hours from the provider that knew them, shared by every trip. One row per
 * place, never per date: the day's hours are worked out when read. Rows are refetched after 30 days.
 */
export const placeHours = pgTable("place_hours", {
  placeId: text("place_id").primaryKey(),
  provider: text("provider", { enum: ["google", "foursquare"] }).notNull(),
  weekdayDescriptions: jsonb("weekday_descriptions").$type<string[]>(),
  regularHours: jsonb("regular_hours").$type<RegularHours[]>(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});
