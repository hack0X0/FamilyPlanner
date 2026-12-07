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

Everything saves to the browser's localStorage on every change — no backend,
no login, works offline. Settings in the sidebar export/import a JSON backup.

## Where to take it next

1. **Accounts + sync:** add NextAuth and move `lib/store.ts` persistence to an API
   route backed by Postgres (Prisma + Supabase/Neon) so each family member can
   sign in and share one planner.
2. **Reminders:** a cron job (Vercel Cron) hitting an API route to send dose /
   refill / renewal notifications by email or push.
3. **Mobile:** wrap with Capacitor, or rebuild the shell in Expo reusing
   `lib/types.ts` and the alert/scheduling logic as-is.
