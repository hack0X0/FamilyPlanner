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

There's no test framework. To check a change, type-check it and look at the page in `npm run dev`.

**Avoid running `npm run build` while `npm run dev` is running.** Both write to `.next/`, so the build breaks the dev server. Stop the dev server first, or just use `tsc`.

## Architecture

A single-page family planner built with Next.js 14 (App Router), React 18, TypeScript (strict) and Tailwind 3. Everything runs in the browser: there is no backend, API route, database or auth.

### The app shell

[app/page.tsx](app/page.tsx) is the whole shell: a sidebar on desktop and a bottom tab bar on mobile.

- Sections switch through local `tab` state, not the router.
- `?tab=<id>` opens a section directly, for example `/?tab=medications`.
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
- Date helpers: `todayStr`, `monthStr`, `parseDate`, `addDays`, `daysUntil`, `fmtDate`.

### Components

- [components/ui.tsx](components/ui.tsx) is the design kit:
  - style tokens: `card`, `input`, `select`, `btn`, `pillBtn`, `plusBtn`, `linkBtn`, `eyebrow`;
  - the line-icon set (`<Icon name=…>`);
  - building blocks such as `PageHeader`, `SectionHeader`, `CardHeader`, `Avatar`, `MemberPill`, `MemberChip`, `CheckCircle`, `IconButton`, `Badge`, `DueBadge`, `CopyButton`, `EditableText`, `MemberSelect`, `PlusButton` and `Field`.
- [components/doses.tsx](components/doses.tsx) has `dosesOn()` and `DoseList`. These are shared by Today, Medications and Calendar, and include the taken/skip toggles that adjust `quantityLeft`.
- [components/sections.tsx](components/sections.tsx):
  - Today (`Dashboard`) and `Calendar`, which share `EventList` and `TaskList`;
  - Groceries, SelfCare, Workouts, Notes, Money and Settings.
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
