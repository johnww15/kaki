-- Kaki schema. Run once in Supabase SQL editor (Dashboard > SQL Editor > New query).
-- Demo-grade RLS: elder-facing tables are readable/writable by the anon key,
-- scoped only by knowing an elder_id (obtained via the pairing link — obscurity,
-- not real auth). Caregiver-facing tables require a logged-in caregiver linked
-- via elder_caregivers. Tighten before any real pilot use.

create extension if not exists "pgcrypto";

-- Caregivers: one row per Supabase auth user (caregiver login).
-- phone is nullable, collected at signup (editable later) — surfaced to the
-- elder's device at pairing time as a direct-call fallback if a network
-- write ever fails (see SHINE-tracker/GPS.md). Added 2026-07-26; existing
-- live DBs need the migration below.
create table caregivers (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  phone text,
  created_at timestamptz not null default now()
);

-- Elders: no login. Identified only by id, paired to a device via pairing_tokens.
-- phone is nullable and caregiver-entered — used for the screen 4 "Call {elder}"
-- tel: link. Added 2026-07-25; existing live DBs need the migration below.
create table elders (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  created_at timestamptz not null default now()
);

-- Many-to-many: which caregivers watch which elders.
create table elder_caregivers (
  elder_id uuid not null references elders(id) on delete cascade,
  caregiver_id uuid not null references caregivers(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (elder_id, caregiver_id)
);

-- One-time link/code a caregiver generates to pair an elder's device.
-- Elder app redeems the token once, stores elder_id in localStorage, token is spent.
create table pairing_tokens (
  token uuid primary key default gen_random_uuid(),
  elder_id uuid not null references elders(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  redeemed_at timestamptz
);

-- A named walking route belonging to an elder (e.g. "Market walk"). `path` is
-- a GeoJSON LineString copied over from a promoted route_recordings row —
-- nullable, since a route created via the plain text-only note flow (no GPS
-- recording involved) never gets one. A null path means "no real drift
-- detection possible for this route," not a bug — see SHINE-tracker/GPS.md.
create table routes (
  id uuid primary key default gen_random_uuid(),
  elder_id uuid not null references elders(id) on delete cascade,
  name text not null,
  path jsonb,
  created_at timestamptz not null default now()
);

-- Landmark-based instruction steps within a route, ordered by step_order.
create table route_notes (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references routes(id) on delete cascade,
  step_order int not null,
  landmark text not null,
  instruction text not null,
  applies_near text,
  applies_near_lat double precision,
  applies_near_lng double precision,
  created_at timestamptz not null default now()
);

-- A pending GPS recording, not yet a usable route — see SHINE-tracker/GPS.md.
-- Created by whoever (caregiver or elder device) starts a "record my walk"
-- session; path is a GeoJSON LineString ({type, coordinates: [[lng,lat],...]},
-- note the GeoJSON lng/lat order — opposite of applies_near_lat/lng above).
-- A caregiver later "promotes" this into a real routes row (path copied
-- across) once they've added route_notes to it; a route with no notes isn't
-- considered usable/walkable yet. This table can then be deleted, or left
-- for the caregiver to delete manually later.
create table route_recordings (
  id uuid primary key default gen_random_uuid(),
  elder_id uuid not null references elders(id) on delete cascade,
  path jsonb not null default '{"type": "LineString", "coordinates": []}'::jsonb,
  created_at timestamptz not null default now()
);

-- One walk = one traversal of a route by the elder.
create table walk_sessions (
  id uuid primary key default gen_random_uuid(),
  elder_id uuid not null references elders(id) on delete cascade,
  route_id uuid not null references routes(id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  status text not null default 'active' check (status in ('active', 'completed', 'abandoned'))
);

-- A single drift/disorientation incident within a walk session.
create table drift_events (
  id uuid primary key default gen_random_uuid(),
  walk_session_id uuid not null references walk_sessions(id) on delete cascade,
  detected_at timestamptz not null default now(),
  duration_off_route_seconds int,
  tier int not null default 1 check (tier in (1, 2)),
  -- Real GPS position at the moment tier1 fired (useDriftDetector) — null for
  -- manually-triggered drift ("Simulate drift", the AlertsPage test-alert
  -- button), which have no real reading to record. AlertsPage's
  -- DeviationMapCard falls back to the abstract SVG diagram when null.
  detected_lat double precision,
  detected_lng double precision,
  tier1_responded_at timestamptz,
  tier1_response text check (tier1_response in ('ok', 'help')),
  tier2_notified_at timestamptz,
  resolved_at timestamptz
);

alter table caregivers enable row level security;
alter table elders enable row level security;
alter table elder_caregivers enable row level security;
alter table pairing_tokens enable row level security;
alter table routes enable row level security;
alter table route_notes enable row level security;
alter table route_recordings enable row level security;
alter table walk_sessions enable row level security;
alter table drift_events enable row level security;

-- Caregivers: can read/update their own row.
create policy "caregiver self" on caregivers
  for all using (id = auth.uid());
-- anon (elder device) needs to read a linked caregiver's name/phone for the
-- direct-call fallback — same open-by-obscurity model as "anon reads elder"
-- above (elder_id/caregiver linkage is the secret, not a real auth check).
create policy "anon reads caregivers" on caregivers
  for select to anon using (true);

-- elder_caregivers: a caregiver sees/manages only their own links.
create policy "caregiver sees own links" on elder_caregivers
  for all using (caregiver_id = auth.uid());
-- anon (elder device) needs this to discover which caregiver(s) are linked
-- to itself, to then read their name/phone for the direct-call fallback.
create policy "anon reads elder_caregivers" on elder_caregivers
  for select to anon using (true);

-- Elders: readable by a linked caregiver; anon can read (elder app needs its own name/id).
create policy "linked caregiver reads elder" on elders
  for select using (
    exists (select 1 from elder_caregivers ec where ec.elder_id = elders.id and ec.caregiver_id = auth.uid())
  );
create policy "anon reads elder" on elders
  for select to anon using (true);
create policy "linked caregiver inserts elder" on elders
  for insert to authenticated with check (true);
create policy "linked caregiver updates elder" on elders
  for update using (
    exists (select 1 from elder_caregivers ec where ec.elder_id = elders.id and ec.caregiver_id = auth.uid())
  );
-- No UI wires this up yet (no "Delete elder" button exists) — this only
-- closes the RLS gap. Deleting an elder cascades to ALL of their data:
-- elder_caregivers, pairing_tokens, routes (+ route_notes), walk_sessions
-- (+ drift_events), route_recordings. Any future "Delete elder" button
-- should have a real confirmation step given that blast radius.
create policy "linked caregiver deletes elder" on elders
  for delete using (
    exists (select 1 from elder_caregivers ec where ec.elder_id = elders.id and ec.caregiver_id = auth.uid())
  );

-- pairing_tokens: caregiver creates/reads tokens for their own elders; anon can redeem (select+update) by token.
create policy "caregiver manages own pairing tokens" on pairing_tokens
  for all using (
    exists (select 1 from elder_caregivers ec where ec.elder_id = pairing_tokens.elder_id and ec.caregiver_id = auth.uid())
  );
create policy "anon redeems pairing token" on pairing_tokens
  for select to anon using (true);
create policy "anon marks token redeemed" on pairing_tokens
  for update to anon using (true);

-- Routes / route_notes: caregiver manages their elders' routes; anon (elder app) reads only.
create policy "caregiver manages routes" on routes
  for all using (
    exists (select 1 from elder_caregivers ec where ec.elder_id = routes.elder_id and ec.caregiver_id = auth.uid())
  );
create policy "anon reads routes" on routes
  for select to anon using (true);

create policy "caregiver manages route_notes" on route_notes
  for all using (
    exists (
      select 1 from routes r
      join elder_caregivers ec on ec.elder_id = r.elder_id
      where r.id = route_notes.route_id and ec.caregiver_id = auth.uid()
    )
  );
create policy "anon reads route_notes" on route_notes
  for select to anon using (true);

-- route_recordings: same anon/caregiver split as walk_sessions/drift_events
-- below — anon (elder device) has no login so can't be scoped tighter than
-- "any anon request," caregiver access is scoped via elder_caregivers same
-- as everywhere else.
create policy "anon manages route_recordings" on route_recordings
  for all to anon using (true) with check (true);
create policy "caregiver manages route_recordings" on route_recordings
  for all using (
    exists (select 1 from elder_caregivers ec where ec.elder_id = route_recordings.elder_id and ec.caregiver_id = auth.uid())
  );

-- walk_sessions / drift_events: anon (elder app) can insert/update its own walk;
-- linked caregiver can read/resolve, and can also create one for their own
-- elder (screen 4's "Send test alert" demo trigger; also generally useful
-- for a caregiver manually logging a concern later). Added 2026-07-25.
create policy "anon manages walk_sessions" on walk_sessions
  for all to anon using (true) with check (true);
create policy "caregiver reads walk_sessions" on walk_sessions
  for select using (
    exists (select 1 from elder_caregivers ec where ec.elder_id = walk_sessions.elder_id and ec.caregiver_id = auth.uid())
  );
create policy "caregiver creates walk_sessions" on walk_sessions
  for insert to authenticated with check (
    exists (select 1 from elder_caregivers ec where ec.elder_id = walk_sessions.elder_id and ec.caregiver_id = auth.uid())
  );

create policy "anon manages drift_events" on drift_events
  for all to anon using (true) with check (true);
create policy "caregiver reads/resolves drift_events" on drift_events
  for select using (
    exists (
      select 1 from walk_sessions ws
      join elder_caregivers ec on ec.elder_id = ws.elder_id
      where ws.id = drift_events.walk_session_id and ec.caregiver_id = auth.uid()
    )
  );
create policy "caregiver creates drift_events" on drift_events
  for insert to authenticated with check (
    exists (
      select 1 from walk_sessions ws
      join elder_caregivers ec on ec.elder_id = ws.elder_id
      where ws.id = drift_events.walk_session_id and ec.caregiver_id = auth.uid()
    )
  );
create policy "caregiver updates drift_events" on drift_events
  for update using (
    exists (
      select 1 from walk_sessions ws
      join elder_caregivers ec on ec.elder_id = ws.elder_id
      where ws.id = drift_events.walk_session_id and ec.caregiver_id = auth.uid()
    )
  );
