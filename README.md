# Tripboard

Turn the group chat, saved reels and booking emails into one shared trip map.

**[usetripboard.vercel.app](https://usetripboard.vercel.app)**

[![Tripboard demo: a group chat, a saved reel and a booking email become a planned Lisbon trip, with dinners drafted by Claude and costs split four ways](docs/media/tripboard-demo.webp)](docs/media/tripboard-demo.mp4)

- **Paste a booking.** Flights and hotels are read from the email, and you check them before they're added.
- **Ask for ideas.** The assistant finds real places near your hotel and puts them on the map.
- **Or ask Claude.** It drafts changes to your trip, and nothing changes until you apply them.
- **Plan the day.** Stops, weather, opening hours and the route in one view.
- **Split the costs.** See who owes whom, to the cent.

## Run it locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

It opens in demo mode with no keys. To connect live services, see [setup](docs/setup.md).

Before pushing, run the same checks as CI:

```bash
npm run typecheck && npm run lint && npm test
```

## How it's built

Next.js on Vercel, Supabase Postgres through Drizzle, Better Auth, Mapbox, and Google Places. Claude and other apps connect over [MCP](https://modelcontextprotocol.io) at `/api/mcp`.

## Docs

- [Setup and operations](docs/setup.md): environment variables, connected apps, database and migrations, admin, privacy
- [Google Cloud and platform analytics](docs/gcp-integration.md)
- [Changelog](https://usetripboard.vercel.app/changelog)
- [Contributing rules](AGENTS.md): versioning and git workflow
