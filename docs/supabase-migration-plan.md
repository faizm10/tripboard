# Plan: move Tripboard from Neon to Supabase

Status: **implemented in v0.60.0** (2026-12-21) with option A, self-hosted Better Auth. Written the same day against v0.59.0.

Where the implementation differed from this plan:
- The Neon packages and `neon.ts` were removed in the same PR rather than two weeks later. Rollback is reverting the PR and restoring the Neon env vars.
- Neon ran Postgres 18.7 and Supabase runs 17. The dump used `pg_dump` 18 and restored cleanly (plain tables, `plpgsql` only).
- Only `neon_auth.user`, `session`, `account` and `verification` were copied. The organization/jwks/project_config tables were unused, and `project_config` held Neon's encrypted secrets.
- `better_auth."user".banned` was normalized to `false NOT NULL` (it was nullable on Neon). RLS was turned on for every table, as a second layer behind the disabled Data API.
- `supabase/better-auth-schema.sql` creates the auth tables on a fresh database.

## TL;DR

- **Database:** move it with the Supabase CLI plus `psql`, keep Drizzle and the existing `drizzle/` SQL files, and swap the driver from `@neondatabase/serverless` (HTTP) to `postgres` (postgres.js) on Supabase's transaction pooler.
- **Sign-in:** Neon Auth can't stay behind, because it lives in the Neon database. **Recommended: run Better Auth ourselves** on Supabase Postgres, not Supabase Auth. Neon Auth already *is* Better Auth 1.6.23. Self-hosting it keeps every user id, every password and every Google link, and most auth code keeps its shape. Moving to Supabase Auth would force every email/password user to reset their password, because Supabase can't verify Better Auth's scrypt hashes (details in [Auth decision](#2-auth-decision)).
- **Must not miss:** Supabase exposes the `public` schema over its Data API by default. Turn the Data API off (we only use Drizzle), or every table without RLS can be read with the anon key.
- **Bonus:** Suspend and Restore in `/admin` are broken today. `db.transaction()` throws `No transactions support in neon-http driver` (`src/app/admin/actions.ts:25,40`). Moving to postgres.js fixes that.
- **Effort:** about 3–4 focused days, plus a cutover window of about 30 minutes.

## 1. Is it worth it?

Reasons to move:
- Neon free-plan limits already shape the code: the 402 "over plan quota" handling in `src/lib/health.ts` and `src/lib/auth-status.ts`, and the cold-start notes in `docs/gcp-integration.md`.
- Supabase brings a database, auth, storage and a dashboard in one project, and the CLI can script setup.
- Real interactive transactions (see the bug above).

Reasons to stay:
- Neon branches (`neon.ts`, 7-day TTL preview branches) have no free equivalent. Supabase branching is a paid feature.
- Managed auth goes away. We'd own Better Auth upgrades, the Google OAuth client and the auth secret.
- Supabase free projects pause after about a week with no activity, much as Neon suspends compute. Check current plan limits on supabase.com/pricing before deciding. **Write down the actual reason for the move here before starting.**

## 2. Auth decision

What the app depends on today:
- `createNeonAuth` (`src/lib/auth.ts`): `getSession`, `middleware` (`src/proxy.ts`), `handler` (`src/app/api/auth/[...path]/route.ts`), `signIn.email`, `signUp.email`, `updateUser`, `signOut` (`src/lib/auth-actions.ts`).
- Google sign-in in a popup that POSTs to `/api/auth/sign-in/social` (`src/components/auth/google-sign-in-button.tsx`), then hands the session over through `?neon_auth_session_verifier=` (`src/lib/google-auth.ts`, `src/components/auth/google-auth-callback.tsx`, `src/lib/auth-routes.ts`).
- Direct SQL against `neon_auth.user` / `neon_auth.session` (`src/lib/db/neon-auth-schema.ts`): ban checks (`src/lib/auth.ts`, `src/lib/planning/connections.ts`), suspend/restore (`src/app/admin/actions.ts`), stats and people lists (`src/lib/admin.ts`).
- User ids are `uuid` in `neon_auth.user` and are stored as **text with no foreign keys** in `trips.owner_id`, `trip_members.user_id`, `trip_invitation_acceptances.user_id` and the assistant/planning tables.
- No password-reset, email-verification or OTP flows in the app, so no email sender is needed.

| | **A. Self-hosted Better Auth (recommended)** | B. Supabase Auth |
|---|---|---|
| User ids | Unchanged: rows are copied as they are | Must be re-created in `auth.users`; keeping the same uuid needs the admin API to accept `id` (unverified). Otherwise every `user_id` column needs rewriting |
| Passwords | Keep working: same scrypt hashes, same library | **Every email/password user must reset.** Supabase verifies only bcrypt, `$argon2i`/`$argon2id` and `$fbscrypt$` ([source](https://github.com/supabase/auth/blob/master/internal/crypto/password.go)); Better Auth's `salt:hexkey` scrypt falls through to bcrypt and fails |
| Google | `account` rows are kept, so the same people get linked | Re-linked by verified email on first Google sign-in |
| Bans | Better Auth admin plugin uses the same `banned`/`banReason`/`banExpires` columns | Rewrite to `auth.users.banned_until` |
| Sessions | Everyone signs in once (cookie name changes) | Everyone signs in once |
| Code churn | ~15 files, mostly renames | ~25 files: `@supabase/ssr` client, new callback route, forms, admin queries |
| We own | Better Auth upgrades, Google OAuth client, secret | Little: Supabase runs it |
| Lock-in | Plain tables in our Postgres | Supabase-specific `auth` schema |

Choose B only if you specifically want Supabase-managed auth (RLS tied to `auth.uid()`, Supabase dashboard user management) and accept forcing password resets.

## 3. Database approach

- **Driver:** `drizzle-orm/postgres-js` with `postgres(url, { prepare: false })`, per [Supabase's Drizzle guide](https://supabase.com/docs/guides/database/drizzle). The transaction pooler doesn't support prepared statements ([why](https://supabase.com/docs/guides/troubleshooting/disabling-prepared-statements-qL8lEL)). Keep the lazy singleton in `src/lib/db/index.ts`.
- **Connection strings:**
  - `DATABASE_URL` (runtime on Vercel): **transaction pooler**, port 6543.
  - `DATABASE_URL_DIRECT` (new, for `drizzle-kit`, `pg_dump` and `psql`): **session pooler**, port 5432, which Supabase's Neon guide uses. Point `drizzle.config.ts` at it.
- **Migrations:** keep Drizzle as the source of truth (`src/lib/db/schema.ts` → `npm run db:generate` → `drizzle/*.sql`). Don't add `supabase/migrations/`. Migrations are applied by hand today (README), so there's no `__drizzle_migrations` table to get out of sync. The restored dump *is* the current schema.
- **Data API / RLS:** turn off the Data API in the dashboard (or expose no schemas in `supabase/config.toml` under `[api]`). The app only talks to Postgres through Drizzle on the server, so no RLS policies are needed. Run the Security Advisor afterwards and confirm nothing in `public` is exposed.
- **Auth tables:** restore Neon's `neon_auth` schema and rename it `better_auth` (the name `auth` is taken by Supabase).

## 4. Steps

### Phase 0: prep (half a day)
1. `brew upgrade supabase`: installed is 2.31.8, latest is 3.x. Re-read `supabase db dump --help` afterwards in case flags changed.
2. Install Postgres client tools that match or beat Neon's server version (`brew install libpq`, or `postgresql@17`) for `pg_dump`/`psql`.
3. On Neon (read-only): note the Postgres version, `pg_database_size`, row counts per table, installed extensions (`select extname from pg_extension`), and the table list in `neon_auth` (`\dt neon_auth.*`). Save the counts to compare later.
4. Create a Google OAuth client in the `tripboard-ops` GCP project with redirect `https://<prod-domain>/api/auth/callback/google` (and `http://localhost:3000/api/auth/callback/google`).
5. Optional, independent of the move: fix the admin transaction bug now by switching `src/lib/db/index.ts` to `drizzle-orm/neon-serverless` (Pool over WebSockets).

### Phase 1: Supabase project (about 1 hour)
```bash
supabase login
supabase orgs list
supabase projects create tripboard --org-id <org> --region <closest to Neon/Vercel region> --db-password <generated>
supabase init        # writes supabase/config.toml (commit it)
supabase link --project-ref <ref>
```
Then in the dashboard: turn off the Data API, and copy the session-pooler and transaction-pooler URIs.

### Phase 2: code (1.5–2 days, one PR)
1. **Driver:** `npm i postgres`, `npm rm @neondatabase/serverless`. Rewrite `src/lib/db/index.ts`. Add `DATABASE_URL_DIRECT` to `drizzle.config.ts`, `src/lib/env.ts` and `.env.example`.
2. **Auth server:** `npm i better-auth@1.6.23` (pin to the version Neon used first; upgrade later). New `src/lib/auth.ts` with `betterAuth({ database: drizzleAdapter(db, { provider: "pg", schema }), emailAndPassword: { enabled: true }, socialProviders: { google }, plugins: [admin(), nextCookies()] })`, mapped onto `pgSchema("better_auth")`. Check the plugin list against what Neon enabled (Phase 0, step 3 table list). Rename `getNeonAuth` and `isNeonAuthConfigured`, and keep `getViewer`'s shape.
3. **Auth route:** `src/app/api/auth/[...path]/route.ts` → `toNextJsHandler(auth)`.
4. **Proxy:** `src/proxy.ts`: replace `auth.middleware` with a session-cookie check (`getSessionCookie`) and redirect to `LOGIN_URL`. Keep the public-path logic.
5. **Actions:** `src/lib/auth-actions.ts` → `auth.api.signInEmail` / `signUpEmail` / `updateUser` / `signOut` with `headers()`. `src/lib/auth-errors.ts`: map Better Auth error codes.
6. **Google:** the popup can keep POSTing `/api/auth/sign-in/social`. Better Auth sets the cookie on its own callback, so the `neon_auth_session_verifier` hand-off goes away: simplify `src/lib/google-auth.ts`, `src/components/auth/google-auth-callback.tsx`, `src/components/auth/google-sign-in-button.tsx` and `src/lib/auth-routes.ts`.
7. **Schema:** rename `src/lib/db/neon-auth-schema.ts` → `auth-schema.ts` (`pgSchema("better_auth")`, add `account` and `verification`). Update imports in `src/lib/auth.ts`, `src/lib/admin.ts` (including the `pg_stat_user_tables ... schemaname in ('public','neon_auth')` query at line 193), `src/app/admin/actions.ts` and `src/lib/planning/connections.ts`.
8. **Env:** `neonAuthSettings()` → `authSettings()` reading `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. **Set `BETTER_AUTH_SECRET` to the current `NEON_AUTH_COOKIE_SECRET` value.** The ChatGPT planning routes (`src/app/api/planning/chatgpt/route.ts`, `.../callback/route.ts`) encrypt a cookie with it, so reusing it means nothing breaks mid-flow.
9. **Health:** `src/lib/health.ts` / `src/lib/auth-status.ts`: probe `${BETTER_AUTH_URL}/api/auth/ok` (or skip the probe, since auth is now in-process) and remove the Neon 402 wording.
10. **Copy:** `src/app/privacy/page.tsx` ("Neon hosts the database and sign-in"), `src/app/trips/page.tsx:158`, `src/app/admin/page.tsx:25`, `src/components/admin/platform-dashboard.tsx:203`, `README.md`, `docs/gcp-integration.md`.
11. **Tests:** update `src/lib/env.test.ts`, `src/lib/auth.test.ts`, `src/lib/health.test.ts`, `src/components/admin/status-board.test.tsx` and `src/lib/assistant/assistant.test.ts`.
12. **Changelog:** the privacy page and sign-in change visibly, so add a minor-version entry to `src/lib/changelog.ts` and bump `package.json` (see AGENTS.md).
13. Leave `neon.ts` and `@neon/*` packages in place until after cutover (Phase 5).

### Phase 3: rehearsal (half a day)
Run the data move against the Supabase project with prod data, point a Vercel **preview** deployment at it, and test:
```bash
export NEON_URL="postgresql://...neon.tech/neondb?sslmode=require"            # direct, NOT pooled
export SUPA_URL="postgresql://postgres.<ref>:<pw>@aws-0-<region>.pooler.supabase.com:5432/postgres"  # session pooler

# Preferred: Supabase CLI against any Postgres URL. Check what it would run first.
supabase db dump --db-url "$NEON_URL" --dry-run
supabase db dump --db-url "$NEON_URL" -f schema.sql                 # roles/schema
supabase db dump --db-url "$NEON_URL" --data-only --use-copy -f data.sql

# Fallback, the command Supabase's Neon guide documents:
pg_dump "$NEON_URL" --clean --if-exists --quote-all-identifiers --no-owner --no-privileges > dump.sql

psql "$SUPA_URL" -f schema.sql && psql "$SUPA_URL" -f data.sql     # or -f dump.sql
psql "$SUPA_URL" -c 'ALTER SCHEMA neon_auth RENAME TO better_auth;'
```
- If the CLI dump leaves out `neon_auth` or adds Supabase-only objects, use the `pg_dump` fallback with `--schema=public --schema=neon_auth`.
- Drop any Neon-only extensions the restore complains about (from the Phase 0 list).
- Compare row counts with Phase 0, and check `supabase inspect db table-stats --linked`.
- Smoke test on the preview: email sign-in with an existing account, Google sign-in with an existing account, sign-up, open a trip, invite someone, suspend and restore someone in `/admin`, assistant keys still decrypt, `/api/health` is green.
- Run `npm run typecheck && npm run lint && npm test`.
- Wipe and redo the data move at cutover (or `--clean` handles it).

### Phase 4: cutover (about 30 minutes, low-traffic hour)
1. Freeze writes on Neon: `ALTER DATABASE neondb SET default_transaction_read_only = on;`. The HTTP driver opens new connections, so this takes effect at once. Users see save errors for the window.
2. Final dump and restore (Phase 3 commands), schema rename, row-count check.
3. In Vercel production: set `DATABASE_URL`, `DATABASE_URL_DIRECT`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then merge the Phase 2 PR, which deploys main.
4. Smoke test production (same list as Phase 3). Everyone gets signed out once. That's expected.

**Rollback:** promote the previous Vercel deployment, restore the old env vars, and run `ALTER DATABASE neondb SET default_transaction_read_only = off;`. Anything written to Supabase after cutover would be lost, so decide within the first hour.

### Phase 5: cleanup (after about 2 weeks stable)
- Remove `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` and the Neon Vercel integration.
- `npm rm @neondatabase/auth @neon/config @neon/env`, delete `neon.ts`, and drop the Neon skills from `skills-lock.json` / `.agents/skills/neon*` if they're no longer wanted.
- Take a final Neon backup, then delete the Neon project.
- Optional: `supabase start` for a local database instead of the `localhost:5432` fallback in `drizzle.config.ts`.

## 5. Files that change

Every file that mentions Neon today (`grep -ril neon src *.ts *.md docs .env.example`):

| File | Change |
|---|---|
| `src/lib/db/index.ts` | postgres.js driver |
| `src/lib/db/neon-auth-schema.ts` | → `auth-schema.ts`, `better_auth` schema, add `account`/`verification` |
| `src/lib/auth.ts` | `betterAuth(...)` instead of `createNeonAuth` |
| `src/proxy.ts` | session-cookie check |
| `src/app/api/auth/[...path]/route.ts` | `toNextJsHandler` |
| `src/lib/auth-actions.ts`, `src/lib/auth-errors.ts` | `auth.api.*`, error codes |
| `src/lib/google-auth.ts`, `src/lib/auth-routes.ts`, `src/components/auth/google-auth-callback.tsx`, `google-sign-in-button.tsx`, `src/app/auth/callback/page.tsx` | drop the session-verifier hand-off |
| `src/lib/env.ts`, `.env.example`, `drizzle.config.ts` | new env names, direct URL |
| `src/lib/health.ts`, `src/lib/auth-status.ts` | new probe, drop the 402 wording |
| `src/lib/admin.ts`, `src/app/admin/actions.ts`, `src/lib/planning/connections.ts` | import from `auth-schema` and the schema name in stats |
| `src/app/api/planning/chatgpt/route.ts`, `.../callback/route.ts` | `authSettings()` |
| `src/app/sign-in/page.tsx`, `src/app/sign-up/page.tsx` | renamed helper |
| `src/app/privacy/page.tsx`, `src/app/trips/page.tsx`, `src/app/admin/page.tsx`, `src/components/admin/platform-dashboard.tsx` | copy |
| tests (5 files above) | mocks and env names |
| `README.md`, `docs/gcp-integration.md` | setup docs |
| `package.json`, `package-lock.json`, `src/lib/changelog.ts` | deps, version and entry |
| `.gitignore` | drop the `.neon` line (Phase 5); add `supabase/.temp` if `supabase init` doesn't |
| `supabase/config.toml` | new, from `supabase init` |
| `neon.ts`, `skills-lock.json` | removed in Phase 5 |

## 6. Effort

| Phase | Estimate |
|---|---|
| 0 Prep | 0.5 day |
| 1 Supabase project | 1 hour |
| 2 Code | 1.5–2 days |
| 3 Rehearsal | 0.5 day |
| 4 Cutover | 30 min |
| 5 Cleanup | 0.5 day, later |

## 7. Risks and open questions

1. **Data API exposure:** if it's left on, `public` tables are reachable with the anon key. Turn it off before restoring data.
2. **Neon Auth's internal tables:** Neon may have extra plugins (JWT/JWKS, organizations) or columns. Read the `neon_auth` table list in Phase 0 and match the Better Auth plugins to it, or Better Auth will error on missing columns.
3. **Password hash format:** confirm on one row of `neon_auth.account.password` that it's Better Auth's `salt:hex` scrypt, then sign in with a known test account during rehearsal.
4. **Google OAuth credentials:** if Neon supplied shared Google credentials, existing `account.accountId` values (Google `sub`) are still the same per user under our own client in the same Google account context. Verify one Google user in rehearsal.
5. **Pooler pipelining:** postgres.js can pipeline queries. If odd hangs or mismatched rows show up on the transaction pooler, switch the runtime to the session pooler.
6. **Supabase free-tier pausing:** the `/api/health` cron in `docs/gcp-integration.md` keeps it awake, but check current plan rules.
7. **Lost preview branches:** `neon.ts` branch policy has no free equivalent. Previews would share one database (or use Supabase branching on a paid plan).
8. **Region:** pick the Supabase region nearest the Vercel function region to avoid adding latency to every query.

## Sources

- [Migrate from Neon to Supabase](https://supabase.com/docs/guides/platform/migrating-to-supabase/neon) (pg_dump/psql steps, session pooler as target)
- [Connecting with Drizzle](https://supabase.com/docs/guides/database/drizzle) (postgres.js, `prepare: false`, turn off the Data API)
- [Disabling prepared statements](https://supabase.com/docs/guides/troubleshooting/disabling-prepared-statements-qL8lEL)
- [Supabase Auth password verification source](https://github.com/supabase/auth/blob/master/internal/crypto/password.go) (bcrypt, argon2i/id, Firebase scrypt only)
- [Supabase password security](https://supabase.com/docs/guides/auth/password-security)
- [Neon: Managed Better Auth can't import other hashes](https://neon.com/docs/auth/migrate/from-supabase) (shows Neon Auth is Better Auth)
- Local: `supabase --help`, `supabase db dump --help`, `supabase db push --help` (CLI 2.31.8)
