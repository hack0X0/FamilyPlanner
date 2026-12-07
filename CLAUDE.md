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

### Docker (production)

```bash
docker compose up -d --build   # build and run at http://localhost:3000
docker build -t family-planner . && docker run -p 3000:3000 family-planner
```

- The [Dockerfile](Dockerfile) is a three-stage build (deps → build → runner) of Next's `output: "standalone"` server, set in [next.config.js](next.config.js). It runs as a non-root user with a health check.
- [docker-compose.yml](docker-compose.yml) runs it read-only, with tmpfs for `/tmp` and `.next/cache` and all capabilities dropped. There's no volume, because all data lives in the browser.
- If you add a `public/` folder, uncomment its `COPY` line in the Dockerfile.
- In Git Bash, prefix `docker run` commands that use `/tmp`-style paths with `MSYS_NO_PATHCONV=1`.

There's no test framework. To check a change, type-check it and look at the page in `npm run dev`.

**Avoid running `npm run build` while `npm run dev` is running.** Both write to `.next/`, so the build breaks the dev server. Stop the dev server first, or just use `tsc`.

## Architecture

A single-page family planner built with Next.js 14 (App Router), React 18, TypeScript (strict) and Tailwind 3. Everything runs in the browser: there is no backend, API route, database or auth.

### The app shell

[app/page.tsx](app/page.tsx) is the whole shell: a sidebar on desktop and a bottom tab bar on mobile.

- Sections switch through local `tab` state, not the router.
- `?tab=<id>` opens a section directly, for example `/?tab=medications`. The calendar gets the full page width; other sections are capped at 960px.
- To add a section, add an entry to `TABS` and a matching render line.

### State

[lib/store.ts](lib/store.ts) `usePlanner()` holds one `PlannerState` object, defined in [lib/types.ts](lib/types.ts).

- On mount it loads the state from localStorage key `family-planner-v1`, or falls back to `seedState()`. It writes the whole object back on every change.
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
  - Groceries, SelfCare, Workouts, Notes, Money and Settings.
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
- **Planned next steps** (from the [README](README.md)): NextAuth plus Postgres sync, Vercel Cron reminders, and Capacitor/Expo mobile apps. Keep [lib/types.ts](lib/types.ts) and the logic in [lib/store.ts](lib/store.ts) framework-agnostic so they can be reused there.
