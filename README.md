# Kaki

Routing & check-in diary for senior walkers. The app follows the route a senior already knows (landmark-based cues, not shortest-path GPS); a caregiver dashboard records routes and receives a quiet alert if the senior drifts off course and doesn't respond. Pilot context: Nee Soon, Singapore.

## Stack

- React (Vite), single app, two routes: senior view + caregiver dashboard. Installable as a PWA.
- Supabase — Postgres, auth, realtime. Schema + RLS: `supabase/schema.sql`.
- Hosting: Vercel.

## Local dev

```bash
npm install
npm run dev
```

Requires `.env.local` (see `.env.example`):

```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

## Deploy

Pushes to `main` auto-deploy via Vercel (once connected to this repo). Manual deploy:

```bash
vercel --prod
```

Env vars (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) set in Vercel project settings, mirrored from the Supabase project dashboard.

No containerization — deliberate choice given managed hosting (Vercel + Supabase): no infra to run/maintain, free tier covers demo/pilot scale.

## GPS modes

Real GPS via the browser Geolocation API by default. A `mockGpsFeed` flag swaps in a scripted coordinate sequence through the same drift-detection code path — used for live demo reliability without faking the underlying capability.

## Project planning

Not part of this repo. Tickets, decisions, and the original design handoff live in the sibling `SHINE-tracker/` folder (one level up), kept out of version control deliberately.
