import { boolean, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

const betterAuth = pgSchema("better_auth");

/**
 * Better Auth's tables. They came over from Neon Auth (which runs Better Auth)
 * with their ids and password hashes intact, and they are created by
 * supabase/better-auth-schema.sql, so they are deliberately kept out of the
 * application's drizzle-kit schema.
 */
export const authUsers = betterAuth.table("user", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("emailVerified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow(),
  role: text("role"),
  banned: boolean("banned").notNull().default(false),
  banReason: text("banReason"),
  banExpires: timestamp("banExpires", { withTimezone: true }),
});

export const authSessions = betterAuth.table("session", {
  id: uuid("id").primaryKey(),
  expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text("ipAddress"),
  userAgent: text("userAgent"),
  userId: uuid("userId").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  impersonatedBy: text("impersonatedBy"),
});

export const authAccounts = betterAuth.table("account", {
  id: uuid("id").primaryKey(),
  accountId: text("accountId").notNull(),
  providerId: text("providerId").notNull(),
  userId: uuid("userId").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  accessToken: text("accessToken"),
  refreshToken: text("refreshToken"),
  idToken: text("idToken"),
  accessTokenExpiresAt: timestamp("accessTokenExpiresAt", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow(),
});

export const authVerifications = betterAuth.table("verification", {
  id: uuid("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow(),
});

/** Signing keys for the access tokens given to connected apps. Private keys are encrypted with BETTER_AUTH_SECRET. */
export const authJwks = betterAuth.table("jwks", {
  id: uuid("id").primaryKey(),
  publicKey: text("publicKey").notNull(),
  privateKey: text("privateKey").notNull(),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expiresAt", { withTimezone: true }),
});

/**
 * The OAuth tables below belong to Better Auth's OAuth provider plugin and hold the apps people
 * connect. They are created by supabase/better-auth-oauth.sql.
 */
export const oauthClients = betterAuth.table("oauthClient", {
  id: uuid("id").primaryKey(),
  clientId: text("clientId").notNull().unique(),
  clientSecret: text("clientSecret"),
  disabled: boolean("disabled").default(false),
  skipConsent: boolean("skipConsent"),
  enableEndSession: boolean("enableEndSession"),
  subjectType: text("subjectType"),
  scopes: text("scopes").array(),
  userId: uuid("userId").references(() => authUsers.id, { onDelete: "cascade" }),
  createdAt: timestamp("createdAt", { withTimezone: true }),
  updatedAt: timestamp("updatedAt", { withTimezone: true }),
  name: text("name"),
  uri: text("uri"),
  icon: text("icon"),
  contacts: text("contacts").array(),
  tos: text("tos"),
  policy: text("policy"),
  softwareId: text("softwareId"),
  softwareVersion: text("softwareVersion"),
  softwareStatement: text("softwareStatement"),
  redirectUris: text("redirectUris").array().notNull(),
  postLogoutRedirectUris: text("postLogoutRedirectUris").array(),
  tokenEndpointAuthMethod: text("tokenEndpointAuthMethod"),
  grantTypes: text("grantTypes").array(),
  responseTypes: text("responseTypes").array(),
  public: boolean("public"),
  type: text("type"),
  requirePKCE: boolean("requirePKCE"),
  referenceId: text("referenceId"),
  metadata: text("metadata"),
});

export const oauthRefreshTokens = betterAuth.table("oauthRefreshToken", {
  id: uuid("id").primaryKey(),
  token: text("token").notNull().unique(),
  clientId: text("clientId").notNull().references(() => oauthClients.clientId, { onDelete: "cascade" }),
  sessionId: uuid("sessionId").references(() => authSessions.id, { onDelete: "set null" }),
  userId: uuid("userId").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
  referenceId: text("referenceId"),
  expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull(),
  revoked: timestamp("revoked", { withTimezone: true }),
  authTime: timestamp("authTime", { withTimezone: true }),
  scopes: text("scopes").array().notNull(),
});

export const oauthAccessTokens = betterAuth.table("oauthAccessToken", {
  id: uuid("id").primaryKey(),
  token: text("token").notNull().unique(),
  clientId: text("clientId").notNull().references(() => oauthClients.clientId, { onDelete: "cascade" }),
  sessionId: uuid("sessionId").references(() => authSessions.id, { onDelete: "set null" }),
  userId: uuid("userId").references(() => authUsers.id, { onDelete: "cascade" }),
  referenceId: text("referenceId"),
  refreshId: uuid("refreshId").references(() => oauthRefreshTokens.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull(),
  scopes: text("scopes").array().notNull(),
});

export const oauthConsents = betterAuth.table("oauthConsent", {
  id: uuid("id").primaryKey(),
  clientId: text("clientId").notNull().references(() => oauthClients.clientId, { onDelete: "cascade" }),
  userId: uuid("userId").references(() => authUsers.id, { onDelete: "cascade" }),
  referenceId: text("referenceId"),
  scopes: text("scopes").array().notNull(),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull(),
});

export const authSchema = {
  user: authUsers,
  session: authSessions,
  account: authAccounts,
  verification: authVerifications,
  jwks: authJwks,
  oauthClient: oauthClients,
  oauthRefreshToken: oauthRefreshTokens,
  oauthAccessToken: oauthAccessTokens,
  oauthConsent: oauthConsents,
};
