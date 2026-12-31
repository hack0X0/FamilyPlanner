# CLAUDE.md

This file gives Claude Code (claude.ai/code) guidance for working in this repository.

## Commands

```bash
npm install      # first run: node_modules is not checked in
npm run dev      # dev server at http://localhost:3000 (or the next free port)
npm run build    # production build; also the main type check (strict TS)
npm run start    # serve the production build
npm run lint     # next lint: no ESLint config exists yet, so the first run asks you to set one up
npx tsc --noEmit -p .   # quick type check without building
```

### Database and Docker

The app uses an **existing** Postgres, such as a self-hosted Supabase; this repo doesn't run one.

```bash
cp .env.example .env           # once: fill in DB_USER / DB_PASSWORD (and DB_HOST / DB_PORT if not local)
npm run dev                    # uses DATABASE_URL from .env
docker compose up -d --build   # the app only, at http://localhost:${APP_PORT:-3000}
```

- **Settings:** everything is in `.env` (template: [.env.example](.env.example)). `DATABASE_URL` is built from the `DB_*` values; Next expands `${VAR}` in `.env`. Comment out `DATABASE_URL` to run `npm run dev` browser-only.
- **Connections:**
  - `npm run dev` connects to `DB_HOST` (default `127.0.0.1`).
  - [docker-compose.yml](docker-compose.yml) builds its own `DATABASE_URL` from the same `DB_*` values, but with host `DB_HOST_DOCKER` (default `host.docker.internal`, mapped to the host), because `127.0.0.1` inside the container is the container itself.
  - Through a Supabase pooler (Supavisor) the user is `<role>.<POOLER_TENANT_ID>`.
  - With the database unreachable, the API returns 500 and the app shows "offline", keeping changes in the browser.
- **On this machine** the database is coincollet's self-hosted Supabase (`/home/greenlawn/coincollet`, pooler on port 5432, Studio at http://localhost:8001). The app logs in as role `familyplanner`, which owns schema `familyplanner` and has `search_path = familyplanner`, so its tables live there, apart from coincollet's.
- **The app container:**
  - It runs read-only (tmpfs for `/tmp` and `.next/cache`, all capabilities dropped).
  - The [Dockerfile](Dockerfile) is a three-stage build (deps → build → runner) of Next's `output: "standalone"` server, set in [next.config.js](next.config.js). It runs as a non-root user with a health check.
- If you add a `public/` folder, uncomment its `COPY` line in the Dockerfile.
- In Git Bash, prefix `docker run` commands that use `/tmp`-style paths with `MSYS_NO_PATHCONV=1`.

There's no test framework. To check a change, type-check it and look at the page in `npm run dev`.

**Avoid running `npm run build` while `npm run dev` is running.** Both write to `.next/`, so the build breaks the dev server. Stop the dev server first, or just use `tsc`.

## Architecture

A single-page family planner built with Next.js 14 (App Router), React 18, TypeScript (strict) and Tailwind 3. The UI runs entirely in the browser; the only server code is the PostgreSQL sync API. Without `DATABASE_URL` the app is browser-only (localStorage), as it was originally.

### Database

- [lib/db.ts](lib/db.ts) (server only, `pg` driver) stores the planner in tables created automatically on first use, in the login's default schema:
  - `planners (id, version, settings jsonb, created_at, updated_at)`: one row per planner. `settings` holds every non-list field of `PlannerState` (income, water, quotes…).
  - `planner_<section> (planner_id, position, id, data jsonb)`: one table per list in `PlannerState` (`planner_members`, `planner_events`, `planner_vehicles`…), one row per item. The mapping is `SECTIONS` in `lib/db.ts`; **a new list field in `PlannerState` needs an entry there**, or it ends up in `settings`.
  - The client still saves the whole planner at once. `savePlanner()` checks the version, then replaces every section's rows, all in one transaction; `loadPlanner()` reads in one snapshot.
  - Every table has row-level security on and no policies, so only its owner (this app) can reach it; on Supabase that keeps it out of the public REST API. Access from Supabase's `anon` and `authenticated` roles is revoked when they exist.
  - There are no migration files: change `SCHEMA` in `lib/db.ts` (keep it idempotent). The planner id is `PLANNER_ID` (default `default`): one household per deployment until there are accounts.
- [docs/API.md](docs/API.md) is the API reference; update it with any change to the routes, `lib/auth.ts`, `lib/schema.ts` or `PlannerState`.
- **Section endpoints:** `app/api/[section]` (`GET` list, `POST`) and `app/api/[section]/[id]` (`GET`, `PATCH`, `DELETE`) serve every list, such as `/api/tasks`; [app/api/settings/route.ts](app/api/settings/route.ts) serves the rest (`GET`, `PATCH`). They're for scripts and other clients: the app itself saves through `/api/planner`. Each change bumps the planner's version, so open browsers pick it up.
- [lib/schema.ts](lib/schema.ts) lists the fields each section accepts, with their checks and defaults. **A new field in `lib/types.ts` needs a rule there** (the type check fails without it). `completePlanner()` fills in sections added since a backup or cached copy was made: add new lists there too, because the server refuses a planner with a list missing.
- [lib/api.ts](lib/api.ts) is shared by the routes. **Every route that touches data must run inside `withPlanner()`**, which checks the session and the database; the middleware skips the API.
- [app/api/planner/route.ts](app/api/planner/route.ts): `GET` → `{ data, version, updatedAt }`, 404 when empty, 503 without a database. `PUT { data, version }` saves only if `version` is still current (0 creates the row), otherwise 409 with the stored copy.
- **Login:** Supabase Auth (email and password), on when `SUPABASE_URL` and `SUPABASE_ANON_KEY` are set. Without them the app and API are open to anyone who can reach the server. Everyone allowed in shares the one planner.
  - The Supabase is shared with coincollet and allows public sign-ups, so an account alone is not enough: `ALLOWED_EMAILS` lists who gets in (empty = nobody).
  - [lib/auth.ts](lib/auth.ts) talks to Supabase from the server only; the browser gets httpOnly session cookies and no Supabase client or key. `checkSession()` returns `in`, `out` or `down` (Supabase unreachable: pages still load, so the app works offline).
  - [middleware.ts](middleware.ts) redirects pages to [/login](app/login/page.tsx) and renews sessions. It skips the API, whose routes check the session through `withPlanner()`.
  - [app/api/login/route.ts](app/api/login/route.ts): `POST` signs in, `DELETE` signs out, `GET` → `{ enabled }`. Sign out is on the Settings page and clears the browser's cached planner once it's saved to the server.
  - There is no sign-up or password reset here: accounts are managed in Supabase.

### The app shell

[app/page.tsx](app/page.tsx) is the whole shell: a sidebar on desktop and a bottom tab bar on mobile.

- Sections switch through local `tab` state, not the router.
- `?tab=<id>` opens a section directly, for example `/?tab=medications`. The calendar gets the full page width; other sections are capped at 960px.
- To add a section, add an entry to `TABS` and a matching render line.

### State

[lib/store.ts](lib/store.ts) `usePlanner()` holds one `PlannerState` object, defined in [lib/types.ts](lib/types.ts).

- On mount it fetches `/api/planner`. If the database is empty, it uploads the browser's copy (or `seedState()`); if there's no database (503), it uses localStorage key `family-planner-v1`, or falls back to `seedState()`.
- Every change is cached in localStorage and `PUT` to the server after 700 ms. `family-planner-v1-sync` records the server version and whether there are unsaved edits, so offline edits are sent later. On a 409 the server copy wins, and the local copy is kept in `family-planner-v1-conflict-backup`. The exception is Reset and Import (`replacing`): they are deliberate, so they save again over the newer server copy. Returning to the tab reloads changes made on other devices.
- `sync` (a `SyncStatus`) is shown on the Settings page.
- `state` is `null` until that first load finishes, which avoids SSR/hydration mismatches. Keep any `localStorage` access inside effects or handlers.
- JSON export/import and `resetToSample()` also live here.

### Update pattern

Every section component takes `{ s, up }`.

- `s` is the current `PlannerState`.
- `up(fn)` runs `fn` on a `structuredClone` of the state, so the updater may mutate its argument and return it: `up((p) => { p.tasks.push(...); return p; })`.
- The `Up` type is exported from [components/ui.tsx](components/ui.tsx).

### Domain logic in [lib/store.ts](lib/store.ts)

- `medDueOn()` decides whether a medication is due on a date. It checks the course start/end dates, then the schedule: daily, weekdays, or custom days.
- `buildAlerts()` builds the "Coming up" list:
  - refills due within 7 days, or 5 or fewer pills left;
  - insurance renewals and expiring documents within 60 days;
  - birthdays within 14 days.
  - car registration or inspection within 30 days (or overdue), and oil changes due within 14 days or 500 miles.
- Date helpers: `todayStr`, `monthStr`, `parseDate`, `addDays`, `daysUntil`, `fmtDate`, `dateAt`.
- Event timing: always go through `eventRange()` (start/end Dates), `eventOnDate()` and `eventMinutesOn()` rather than comparing `event.date`, because events can span days.
  - `endDate` is set only when an event ends on a later day.
  - Without `endDate`, an `endTime` earlier than `time` means the next morning, and no `endTime` means one hour.
  - Events also have optional `location`, `notes`, `done` (ticked off) and `allDay`. All-day events run 00:00 to 00:00 on `endDate`, which is exclusive, and show in the all-day strip. They're edited in `EventEditor` in [components/sections.tsx](components/sections.tsx) and exported to `.ics` as LOCATION and DESCRIPTION.

### Components

- [components/ui.tsx](components/ui.tsx) is the design kit:
  - style tokens: `card`, `input`, `select`, `btn`, `pillBtn`, `plusBtn`, `linkBtn`, `eyebrow`;
  - the line-icon set (`<Icon name=…>`);
  - building blocks such as `PageHeader`, `SectionHeader`, `CardHeader`, `Avatar`, `MemberPill`, `MemberChip`, `CheckCircle`, `IconButton`, `Badge`, `DueBadge`, `CopyButton`, `EditableText`, `MemberSelect`, `PlusButton` and `Field`.
- [components/doses.tsx](components/doses.tsx) has `dosesOn()` and `DoseList`. These are shared by Today, Medications and Calendar, and include the taken/skip toggles that adjust `quantityLeft`.
- [components/sections.tsx](components/sections.tsx):
  - Today (`Dashboard`), plus `EventList` and `TaskList`, which Today and the calendar share;
  - Groceries, SelfCare (routines plus `WeightTracker`: per-member weigh-ins in `s.weights`, unit in `s.weightUnit`, switching lb/kg converts stored values), Workouts, Notes, Money and Settings.
- [components/calendar.tsx](components/calendar.tsx) is the calendar:
  - Day, Week and Month views (`?view=day|week|month`). Day and week are an hourly grid; overlapping events sit side by side.
  - Events are coloured by the assigned member's `color`; the person chips show or hide each person's events.
  - Clicking an event opens `EventModal`: just that event, with done, edit, delete and a one-event .ics.
  - Clicking a day or an empty time slot opens `DayModal`, with that day's events, tasks and doses. An empty slot pre-fills its start time.
  - "Export .ics" downloads the events shown, built by `eventsToIcs()` in [lib/ics.ts](lib/ics.ts) with floating local times.
  - "Import .ics" reads a file with `icsToEvents()` and shows `ImportModal` (a preview plus an optional person to assign) before anything is saved.
    - The parser handles UTC, floating and TZID times, all-day events, DURATION, RRULE (expanded within ±1 year), EXDATE, RECURRENCE-ID, and cancelled events.
    - Imported events keep their UID in `icsUid`, so importing the same file twice skips the duplicates. Export reuses that UID.
- [components/cars.tsx](components/cars.tsx) is the Cars page (`?tab=cars`):
  - `Vehicle` and `ServiceRecord` are kept in `s.vehicles` / `s.serviceRecords` (optional; read with `?? []`).
  - Insurance is not stored on the car. `vehicle.policyId` links to an `InsurancePolicy`, so it also shows on the Family page, using `PolicyForm` exported from family.tsx.
  - The car's driver picker lists members for whom `isDriver(m)` is true. That's `member.isDriver`, set on the Family page; when it's unset (older data), adults count as drivers and children don't. Drivers can have a licence number and expiry, which appear in Coming up within 60 days.
  - `nextOilChange()` in [lib/store.ts](lib/store.ts) works out the next oil change from the last "Oil change" record and the interval, whichever of date or miles comes first. Logging a service with a higher mileage updates the odometer.
- [components/symptoms.tsx](components/symptoms.tsx) is the Symptoms page (`?tab=symptoms`). It opens on everyone's timeline; choosing a person shows only theirs, with the guidance card and a "Log symptom" button that opens the form. It also has `SymptomsToday`, which shows on Today only while something was logged in the last 48 hours.
  - Entries are `s.symptoms` (optional; read with `?? []`), one per symptom, temperature, medicine or "no symptoms". Temperatures are always stored in °F (`tempF`); `s.tempUnit` only changes how they're shown.
  - [lib/symptoms.ts](lib/symptoms.ts) has the fever levels, timeline grouping and `guidanceFor()`. **The guidance is health information: its cut-offs come from the AAP and MedlinePlus pages in `SOURCES`. Don't change or add a rule without a source**, and keep the "not medical advice" note on the card.
- [components/family.tsx](components/family.tsx) holds `Family` and `Medications`:
  - Family covers members, insurance and important info, with inline add/edit forms.
  - Medications has the person filter, the dose list for a chosen day, the 7-day adherence chart, Refills, and per-person medication cards.

## Design

The look is copied from a demo on Muse.

- **Colours:** a warm off-white page (`cream`), white cards with `line` borders and `shadow-card`, and sage `accent`.
  - `clay` is peach, used for banners and "renews in" badges.
  - `danger` is for allergies and urgent refills.
  - `water` is pale blue, used for water and event chips.
  - The full palette is in [tailwind.config.ts](tailwind.config.ts). Use these names (and `ink`/`dim` for text) rather than raw Tailwind greys.
- **Type:** Georgia (`font-serif`) for page titles and the wordmark, and the system sans font for everything else. Body text is mostly `text-sm`.
- **Reuse:** use the tokens and components from `ui.tsx` instead of writing new one-off styles.
- **Flex rows:** `input` includes `w-full`, so inside a wrapping flex row, size fields with `basis-[…]` plus `grow`/`grow-0`.

## Conventions

- **Dates** are plain strings: `YYYY-MM-DD`, or `YYYY-MM` for months. Per-day logs are `Record<date, …>`, for example `habit.log`, `routine.log` and `water`. Parse them with `parseDate()` (local noon) to avoid timezone off-by-one errors.
- **Imports** use the `@/` path alias, which maps to the repo root.
- **Changing `PlannerState`:** users' existing saved data will not have a new field.
  - Make the field optional and read it with `?? default`, or bump the storage key and add a migration in `usePlanner()`.
  - Add sample values for it to `seedState()` too.
  - Sample dates in `seedState()` are relative to today, so badges like "Refill in 5d" always look right.
- **Planned next steps** (from the [README](README.md)): one planner per household (Postgres sync and sign-in are done), Vercel Cron reminders, and Capacitor/Expo mobile apps. Keep [lib/types.ts](lib/types.ts) and the logic in [lib/store.ts](lib/store.ts) framework-agnostic so they can be reused there.
