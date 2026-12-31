-- Better Auth tables for connected apps (Claude, ChatGPT and other MCP clients).
-- Run once per database, after supabase/better-auth-schema.sql:
--   psql "$DATABASE_URL_DIRECT" -f supabase/better-auth-oauth.sql

BEGIN;

CREATE TABLE better_auth.jwks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "publicKey" text NOT NULL,
    "privateKey" text NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "expiresAt" timestamp with time zone
);

CREATE TABLE better_auth."oauthClient" (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "clientId" text NOT NULL UNIQUE,
    "clientSecret" text,
    disabled boolean DEFAULT false,
    "skipConsent" boolean,
    "enableEndSession" boolean,
    "subjectType" text,
    scopes text[],
    "userId" uuid REFERENCES better_auth."user"(id) ON DELETE CASCADE,
    "createdAt" timestamp with time zone,
    "updatedAt" timestamp with time zone,
    name text,
    uri text,
    icon text,
    contacts text[],
    tos text,
    policy text,
    "softwareId" text,
    "softwareVersion" text,
    "softwareStatement" text,
    "redirectUris" text[] NOT NULL,
    "postLogoutRedirectUris" text[],
    "tokenEndpointAuthMethod" text,
    "grantTypes" text[],
    "responseTypes" text[],
    public boolean,
    type text,
    "requirePKCE" boolean,
    "referenceId" text,
    metadata text
);

CREATE TABLE better_auth."oauthRefreshToken" (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    token text NOT NULL UNIQUE,
    "clientId" text NOT NULL REFERENCES better_auth."oauthClient"("clientId") ON DELETE CASCADE,
    "sessionId" uuid REFERENCES better_auth.session(id) ON DELETE SET NULL,
    "userId" uuid NOT NULL REFERENCES better_auth."user"(id) ON DELETE CASCADE,
    "referenceId" text,
    "expiresAt" timestamp with time zone NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    revoked timestamp with time zone,
    "authTime" timestamp with time zone,
    scopes text[] NOT NULL
);

CREATE TABLE better_auth."oauthAccessToken" (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    token text NOT NULL UNIQUE,
    "clientId" text NOT NULL REFERENCES better_auth."oauthClient"("clientId") ON DELETE CASCADE,
    "sessionId" uuid REFERENCES better_auth.session(id) ON DELETE SET NULL,
    "userId" uuid REFERENCES better_auth."user"(id) ON DELETE CASCADE,
    "referenceId" text,
    "refreshId" uuid REFERENCES better_auth."oauthRefreshToken"(id) ON DELETE CASCADE,
    "expiresAt" timestamp with time zone NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    scopes text[] NOT NULL
);

CREATE TABLE better_auth."oauthConsent" (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "clientId" text NOT NULL REFERENCES better_auth."oauthClient"("clientId") ON DELETE CASCADE,
    "userId" uuid REFERENCES better_auth."user"(id) ON DELETE CASCADE,
    "referenceId" text,
    scopes text[] NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

CREATE INDEX "oauthClient_userId_idx" ON better_auth."oauthClient" ("userId");
CREATE INDEX "oauthRefreshToken_clientId_idx" ON better_auth."oauthRefreshToken" ("clientId");
CREATE INDEX "oauthRefreshToken_sessionId_idx" ON better_auth."oauthRefreshToken" ("sessionId");
CREATE INDEX "oauthRefreshToken_userId_idx" ON better_auth."oauthRefreshToken" ("userId");
CREATE INDEX "oauthAccessToken_clientId_idx" ON better_auth."oauthAccessToken" ("clientId");
CREATE INDEX "oauthAccessToken_sessionId_idx" ON better_auth."oauthAccessToken" ("sessionId");
CREATE INDEX "oauthAccessToken_userId_idx" ON better_auth."oauthAccessToken" ("userId");
CREATE INDEX "oauthAccessToken_refreshId_idx" ON better_auth."oauthAccessToken" ("refreshId");
CREATE INDEX "oauthConsent_clientId_idx" ON better_auth."oauthConsent" ("clientId");
CREATE INDEX "oauthConsent_userId_idx" ON better_auth."oauthConsent" ("userId");

ALTER TABLE better_auth.jwks ENABLE ROW LEVEL SECURITY;
ALTER TABLE better_auth."oauthClient" ENABLE ROW LEVEL SECURITY;
ALTER TABLE better_auth."oauthRefreshToken" ENABLE ROW LEVEL SECURITY;
ALTER TABLE better_auth."oauthAccessToken" ENABLE ROW LEVEL SECURITY;
ALTER TABLE better_auth."oauthConsent" ENABLE ROW LEVEL SECURITY;

COMMIT;
