# Tripboard

Tripboard turns travel finds from social posts, articles, notes, and group chats into a shared visual trip board with route previews.

Live: [usetripboard.vercel.app](https://usetripboard.vercel.app)

[![Watch the 30-second Tripboard demo: a group chat, a saved reel and a booking email about the same Lisbon trip](docs/media/tripboard-demo.jpg)](docs/media/tripboard-demo.mp4)

**[Watch the demo](docs/media/tripboard-demo.mp4)** (30 seconds, no sound). It plans a Lisbon trip in the live app:

1. **Start with a city.** Pick a destination and dates, and the board opens.
2. **Paste a booking.** The flight and hotel are read from the confirmation email, and you check them before they're added.
3. **Ask for ideas.** The assistant suggests real places near the hotel and puts them on the map.
4. **Or ask Claude.** Claude, connected to Tripboard, drafts dinners for the trip, and nothing changes until you apply them.
5. **Turn saves into a day.** Stops, weather, opening hours and the walking route in one view.
6. **Split the costs.** Log expenses in any listed currency and see who owes whom, to the cent.

## Start locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

The product opens in demo mode with no credentials, including interactive place saving, filters, route previews, mobile bottom sheet, and navigation handoff.

Fill in `.env.local` (or run `vercel env pull .env.local`) to connect live services:

- `DATABASE_URL`: Supabase Postgres for trip data and accounts. Use the **transaction pooler** URI (port 6543) from the project's Connect panel.
- `DATABASE_URL_DIRECT`: the **session pooler** URI (port 5432), used by `drizzle-kit`, `pg_dump` and `psql`.
- `BETTER_AUTH_SECRET`: signs sign-in cookies (Better Auth runs inside the app). At least 32 characters (`openssl rand -base64 32`).
- `BETTER_AUTH_URL`: the public origin, e.g. `https://usetripboard.vercel.app`. Set it for Production only; previews use their own Vercel URL.
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (optional): "Sign in with Google". The OAuth client needs `<origin>/api/auth/callback/google` as an authorized redirect URI. Without them, only email sign-in shows.
- `ADMIN_EMAIL`: server-only email allowed to use the `/admin` control tower. Set it to the verified Tripboard administrator email.
- `NEXT_PUBLIC_MAPBOX_TOKEN` and `MAPBOX_ACCESS_TOKEN`: Mapbox map rendering and Directions.
- `GOOGLE_MAPS_API_KEY`: Google Places (New) and Geocoding for city search, place search, and photos, plus Routes and Time Zone for transit options in the day planner. Server-only.
- `FOURSQUARE_API_KEY`: Fallback place search if the Google key is missing.
- `OPENROUTER_API_KEY`: the trip assistant sidebar ("Ask AI" on a trip). Server-only. Create a free key at [openrouter.ai/keys](https://openrouter.ai/keys).
- `AI_KEYS_SECRET`: encrypts the OpenAI, Anthropic, Gemini and xAI keys people save on `/account` for the assistant. Server-only, at least 32 characters (`openssl rand -base64 32`). Without it, saving keys is off and the free models keep working. Changing it makes saved keys unreadable.
- `GCP_PROJECT_ID` and `GCP_SERVICE_ACCOUNT_KEY` (optional): read-only Google Cloud Monitoring access for the uptime history on `/status`. See [`docs/gcp-integration.md`](docs/gcp-integration.md).
- `VERCEL_API_TOKEN` (optional): deployment history on `/admin/platform`. The project and team are read from Vercel's OIDC token, and `VERCEL_PROJECT_ID` and `VERCEL_TEAM_ID` override them. See [`docs/gcp-integration.md`](docs/gcp-integration.md#platform-analytics-adminplatform).
- `OPENROUTER_MODELS` (optional): comma-separated OpenRouter model ids, tried in order. Defaults to free tool-calling models in `src/lib/assistant/models.ts`. When a free model is retired, swap it here without a code change. Pick models tagged with tool support at [openrouter.ai/models](https://openrouter.ai/models?supported_parameters=tools&max_price=0).

Create the Google key in [Google Cloud Console](https://console.cloud.google.com/google/maps-apis). Enable **Places API (New)**, **Geocoding API**, **Routes API** and **Time Zone API**, restrict the key to those APIs, and paste it into `.env.local` as `GOOGLE_MAPS_API_KEY`. Do not prefix it with `NEXT_PUBLIC_`. Restart `npm run dev` after adding it.

For a linked Vercel project, `vercel env pull .env.local` fills in the non-secret values. Vercel won't download secrets, so it writes `[SENSITIVE]` for them (including `DATABASE_URL` and `BETTER_AUTH_SECRET`). Tripboard treats `[SENSITIVE]`, blank values, and an auth secret shorter than 32 characters as "not set" and stays in demo mode, logging a warning that says which one. Paste real values from the Supabase dashboard to connect live data. Secrets stay server-only; the only browser-exposed value is the intentionally public `NEXT_PUBLIC_MAPBOX_TOKEN`. Drizzle loads `.env.local` for its CLI commands.

## Connect Claude, ChatGPT and other apps

Tripboard is also a remote [MCP](https://modelcontextprotocol.io) server at `<origin>/api/mcp`. People add that address in Claude or ChatGPT, sign in to Tripboard and approve the app, then ask about their trips on the plan they already pay for there. The address and steps are on `/account` under Connected apps.

- **Tools:** `list_trips`, `get_trip` and `search_places` only read. `propose_changes` saves a draft that waits on the trip page until someone on the trip applies or dismisses it. No tool can delete, invite or pay.
- **Sign-in:** OAuth 2.1 through Better Auth's OAuth provider. Apps register themselves, must use PKCE, and get 15-minute tokens that only work at `/api/mcp`. Every call checks the connection, the account and trip membership again, so Disconnect and suspensions apply at once.
- **Privacy:** saved booking codes, email addresses, invite links and the query part of links are taken out of trip text. In free text this is pattern matching, so it can miss an unusual code.
- **Setup:** it needs `BETTER_AUTH_URL` and the tables in `supabase/better-auth-oauth.sql` and `drizzle/0035_connected_apps.sql`. To switch it off, add `connected_apps` to `TRIPBOARD_DISABLE`.

The code is in `src/lib/connect/`.

## Database

Tripboard runs on Supabase Postgres (project `tripboard`, linked in `supabase/config.toml`), reached only through Drizzle on the server. The Supabase Data API is **off** and every table has row-level security on with no policies, so nothing is reachable with the public anon key. Keep it that way: enable RLS on any new table too (`alter table … enable row level security`).

Sign-in is [Better Auth](https://better-auth.com) running inside the app, with its tables in the `better_auth` schema. On a fresh database, create them once with `psql "$DATABASE_URL_DIRECT" -f supabase/better-auth-schema.sql -f supabase/better-auth-oauth.sql`, then apply the files in `drizzle/`.

Schema changes live in `src/lib/db/schema.ts`. Run `npm run db:generate -- --name <change>` to write a new SQL file in `drizzle/`. Migrations are **not** applied on deploy. After merging one, run the new SQL file against production, either in the Supabase SQL editor or with `psql "$DATABASE_URL_DIRECT" -f drizzle/<file>.sql`. If the database falls behind the code, `/admin` shows a warning listing the missing tables and columns.

## Checks

GitHub Actions runs `npm run typecheck`, `npm run lint`, and `npm test` on every pull request. Run the same three locally before pushing.

## Administration

`/admin` is a first-party operations dashboard for the email in `ADMIN_EMAIL`. Only that account can open it, and only once its email is verified; everyone else gets a 404. The Platform tab charts Google API traffic, Places quota use, uptime, Vercel deployments and database table sizes. It reads aggregated account, session, trip, place, and invitation data from the database, and lets the administrator restrict or restore a user’s access with an audit trail. It does not include third-party tracking, trip notes, source URLs, or deletion controls.

## Status and uptime

`GET /api/health` reports on the app, the database, the schema, sign-in, and which provider keys are set. It returns 503 only when the app, database, or sign-in is down, and `?scope=app` skips the outside calls. `/status` is the public view and `/admin/status` adds error details. Uptime history comes from Google Cloud Monitoring uptime checks that probe `/api/health`; setup is in [`docs/gcp-integration.md`](docs/gcp-integration.md).

## Data boundaries

Provider data is treated deliberately:

- Tripboard persists a provider place ID plus user-authored category, note, source link, ordering, and collaborator metadata.
- Place search/details routes use `Cache-Control: no-store`; names, addresses, ratings, hours, and coordinates are fetched live and are not stored in Postgres.
- Places a connected app finds are kept for that person until their next search more than a day later, so a draft can use them by id. Drafts keep the places they suggest.
- The PWA service worker excludes `/api`, Mapbox, Google, and Foursquare requests. It caches only the app shell and same-origin static assets.
- Mapbox Directions is used for planning previews. Google Maps and Apple Maps are external navigation handoffs for live guidance.

## Commands

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run db:generate
```

The database schema lives in `src/lib/db/schema.ts`. Invitation tokens are random, SHA-256 hashed at rest, email-bound, single-use, and expire after seven days.
