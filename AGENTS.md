<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Versioning and changelog

The current version is the top entry of the changelog. It shows in the site footer and the full history lives at `/changelog`.

- **Source of truth:** `src/lib/changelog.ts`. `APP_VERSION` is the top entry. `package.json` (and the top of `package-lock.json`) must carry the same number; `src/lib/changelog.test.ts` fails CI when they drift or when entries are out of order.
- **Major version:** 1.x is Tripboard before AI, 2.x starts at v2.29.0, when the trip assistant arrived. Stay on 2.x unless told otherwise.
- **Every PR that changes what people see** adds one entry at the top of `CHANGELOG` and bumps the version in the same commit:
  - new feature or visible change → bump the **minor** (`2.42.0` → `2.43.0`)
  - fix-only or copy tweak → bump the **patch** (`2.42.0` → `2.42.1`)
  - internal-only changes (CI, refactors, tests) don't need an entry
  - admin-only changes (anything only visible under `/admin`) don't get an entry or a version bump. The changelog is public; write admin changes up in `docs/gcp-integration.md` or `docs/setup.md` instead
- **Entry shape:** `{ version, date: "YYYY-MM-DD", title, pr, changes: [...] }`. Write `changes` for the people using the app, in plain words: what they can now do, not which files moved. Set `pr` once the PR number is known.
- **History:** entries up to v2.41.0 were rebuilt from the merged PRs on GitHub (one minor per PR number, starting at #7, where the app became Tripboard). To catch up after missed releases, list what merged since the top entry and add one entry per PR:

  ```bash
  gh pr list --state merged --limit 20 --json number,title,mergedAt,body
  ```

# Google API costs

Most Google calls here are billed, and `/admin/platform` shows what they cost (`src/lib/google-costs.ts`).

- **Don't call a paid Google endpoint on mount or per keystroke.** Wait for a click, or debounce. Opening hours that loaded with every day plan stop were most of the December 2026 bill.
- **Don't store what Google returns.** Its terms allow keeping place IDs, and coordinates for up to 30 days, but not opening hours or photos.
- **No photos in lists.** Use `PlaceTile`; keep `PlacePhoto` for one large picture on a page.
- **The field mask sets the price.** One Enterprise field, such as opening hours, bills the whole Place Details call at the Enterprise rate. Ask only for the fields you show.
- **Adding a Google call or changing a field mask?** Update `PRICES` in `src/lib/google-costs.ts` so the estimate stays right, and set a daily quota for a new API.

# Git workflow

The agentic-platform work (collaborative planning and TripGuard) lands on the integration branch `agentic-platform`, one small feature at a time, and reaches `main` as a single GitHub pull request (#62).

- **One branch per feature:** branch `feat/<short-name>` from `agentic-platform`. Keep each feature small enough to review in one sitting.
- **One file per commit:** every commit touches exactly one file. The message says what changed in that file and why, in the imperative (`Add trip revision column to the schema`). No two commits share a message: name the file's part in the change, not the feature.
- **Merge as part of the PR:** merge the feature back with `git merge --no-ff feat/<short-name>` and the message `PR #62 (<k>/<total>): <what people can now do or what changed>`, where `<k>` counts the features merged into `agentic-platform` so far. Every feature belongs to GitHub PR #62, so changelog entries from this branch set `pr: 62`.
- **Checks before merging:** `npm run typecheck`, `npm run lint` and `npm test` pass on the feature branch.
- **Migrations:** a feature that changes `src/lib/db/schema.ts` commits the schema, the generated SQL in `drizzle/` and the updated `drizzle/meta/` files as separate commits, and lists the SQL file to run against production in its merge message.
- **Changelog:** a feature that changes what people see adds its changelog entry and version bump in the same branch, still one file per commit (`src/lib/changelog.ts`, `package.json`, `package-lock.json`).
