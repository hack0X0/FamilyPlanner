# Family Planner — Next.js starter package

A calm, Notion-style family planner, modeled on the @ethereallunica planner reel:
Today dashboard with a completion ring, plus Calendar, Family info, Medications,
Groceries, Self-Care, Workouts, Notes, and Money.

## Why Next.js (not Django) for this app

- The planner is a highly interactive, client-heavy UI (check-offs, rings, live
  trackers). React renders that naturally; Django would need a separate JS
  frontend or HTMX workarounds for the same feel.
- One codebase, one language (TypeScript) for UI + future API routes.
- Same ecosystem as React Native/Expo if you later build a mobile app — components
  and the data model carry over.
- Deploys in minutes on Vercel; Django needs a server + database to babysit.

Django is the better pick when the app is mostly forms, admin panels, and
server-rendered CRUD with auth out of the box. This planner is the opposite shape.

## Run it

```bash
npm install
npm run dev
# open http://localhost:3000
```

## What's inside

| File | Purpose |
|---|---|
| `app/page.tsx` | App shell: sidebar (desktop) / bottom tabs (mobile), section routing |
| `app/layout.tsx`, `app/globals.css` | Root layout + Tailwind setup |
| `lib/types.ts` | Full data model: members, insurance, meds, dose logs, tasks, habits, events, groceries, routines, workouts, notes, bills, expenses |
| `lib/store.ts` | State hook (localStorage persistence), seed data, medication scheduling + alert engine (refills, renewals, expiring docs, birthdays) |
| `components/sections.tsx` | Today dashboard, Calendar, Groceries, Self-Care, Workouts, Notes, Money |
| `components/family.tsx` | Family section (members, insurance with copy-to-clipboard policy/group numbers, important info) + Medications tracker (per-person meds, dose check-offs, 7-day adherence, refill tracking) |

## Data

With PostgreSQL configured, the planner is stored in the database and shared by
every device that opens the app: one table per section (`planner_members`,
`planner_events`, `planner_vehicles`…, one row per item) plus a `planners` table
for the version and settings. Each browser keeps a cached copy, so it still works
offline and catches up later. Without a database it falls back to the original
mode: localStorage only, no backend.

Point it at an existing Postgres, such as a self-hosted Supabase:

```bash
cp .env.example .env           # fill in DB_USER / DB_PASSWORD (and DB_HOST / DB_PORT)
npm run dev                    # or: docker compose up -d --build
```

The tables are created on first use. On first connection, the browser's existing
data is uploaded, so nothing is lost when switching over. People sign
in with Supabase Auth: set `SUPABASE_URL`, `SUPABASE_ANON_KEY` and
`ALLOWED_EMAILS` (who may open this planner). Without them, the app is open to
anyone who can reach it. Settings in the sidebar still export/import a JSON backup.

## API

The endpoints, sign-in and data format are described in [docs/API.md](docs/API.md).

## Where to take it next

1. **Households:** Postgres sync (`lib/db.ts`, `app/api/planner`) and sign-in
   (`lib/auth.ts`) are in place, but everyone allowed in shares one planner. Key
   `planners.id` (and each section's `planner_id`) by household instead of `PLANNER_ID`.
2. **Reminders:** a cron job (Vercel Cron) hitting an API route to send dose /
   refill / renewal notifications by email or push.
3. **Mobile:** wrap with Capacitor, or rebuild the shell in Expo reusing
   `lib/types.ts` and the alert/scheduling logic as-is.
