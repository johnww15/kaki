-- Kaki schema. Run once in Supabase SQL editor (Dashboard > SQL Editor > New query).
-- Demo-grade RLS: senior-facing tables are readable/writable by the anon key,
-- scoped only by knowing a senior_id (obtained via the pairing link — obscurity,
-- not real auth). Caregiver-facing tables require a logged-in caregiver linked
-- via senior_caregivers. Tighten before any real pilot use.

create extension if not exists "pgcrypto";

-- Caregivers: one row per Supabase auth user (caregiver login).
-- phone is nullable, collected at signup (editable later) — surfaced to the
-- senior's device at pairing time as a direct-call fallback if a network
-- write ever fails (see SHINE-tracker/GPS.md). Added 2026-07-26; existing
-- live DBs need the migration below.
create table caregivers (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  phone text,
  created_at timestamptz not null default now()
);

-- Seniors: no login. Identified only by id, paired to a device via pairing_tokens.
-- phone is nullable and caregiver-entered — used for the screen 4 "Call {senior}"
-- tel: link. Added 2026-07-25; existing live DBs need the migration below.
create table seniors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  created_at timestamptz not null default now()
);

-- Many-to-many: which caregivers watch which seniors.
create table senior_caregivers (
  senior_id uuid not null references seniors(id) on delete cascade,
  caregiver_id uuid not null references caregivers(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (senior_id, caregiver_id)
);

-- One-time link/code a caregiver generates to pair a senior's device.
-- Senior app redeems the token once, stores senior_id in localStorage, token is spent.
create table pairing_tokens (
  token uuid primary key default gen_random_uuid(),
  senior_id uuid not null references seniors(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  redeemed_at timestamptz
);

-- Named GPS point, senior-scoped (no cross-senior dedup — the same physical
-- spot can be "home" for senior A and "senior A's home" for senior B, as two
-- separate rows). Named by whoever recorded a walk (caregiver or senior),
-- right after they stop recording, labeling that recording's own start/end
-- coordinate — see SHINE-tracker/GPS.md.
create table landmarks (
  id uuid primary key default gen_random_uuid(),
  senior_id uuid not null references seniors(id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  name text not null,
  created_at timestamptz not null default now()
);

-- Global reference list of "safe" points (MRT station, police post, etc) —
-- not senior-scoped, unlike `landmarks`: a given safe spot is safe for any
-- senior in the area, no reason to duplicate it per senior. Caregiver-
-- curated, shared pool any caregiver can add to. Used to pick the nearest
-- one (client-side haversine) when a senior taps "Take me somewhere safe"
-- on the tier1 check-in screen.
create table safe_locations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  lat double precision not null,
  lng double precision not null,
  created_at timestamptz not null default now()
);

-- A named walking route belonging to a senior (e.g. "Market walk"). `path` is
-- a GeoJSON LineString copied over from a promoted route_recordings row —
-- nullable, since a route created via the plain text-only note flow (no GPS
-- recording involved) never gets one. A null path means "no real drift
-- detection possible for this route," not a bug — see SHINE-tracker/GPS.md.
-- `start_landmark_id`/`destination_landmark_id` are copied across from the
-- promoted recording the same way `path` is.
create table routes (
  id uuid primary key default gen_random_uuid(),
  senior_id uuid not null references seniors(id) on delete cascade,
  name text not null,
  path jsonb,
  start_landmark_id uuid references landmarks(id) on delete set null,
  destination_landmark_id uuid references landmarks(id) on delete set null,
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
-- Created by whoever (caregiver or senior device) starts a "record my walk"
-- session; path is a GeoJSON LineString ({type, coordinates: [[lng,lat],...]},
-- note the GeoJSON lng/lat order — opposite of applies_near_lat/lng above).
-- `start_landmark_id`/`destination_landmark_id` are set right after Stop,
-- once whoever recorded has named the start/end point (see `landmarks`).
-- A caregiver later "promotes" this into a real routes row (path + landmark
-- ids copied across) once they've added route_notes to it; a route with no
-- notes isn't considered usable/walkable yet. This table can then be
-- deleted, or left for the caregiver to delete manually later.
create table route_recordings (
  id uuid primary key default gen_random_uuid(),
  senior_id uuid not null references seniors(id) on delete cascade,
  path jsonb not null default '{"type": "LineString", "coordinates": []}'::jsonb,
  start_landmark_id uuid references landmarks(id) on delete set null,
  destination_landmark_id uuid references landmarks(id) on delete set null,
  created_at timestamptz not null default now()
);

-- One walk = one traversal of a route by the senior. `actual_path` is the
-- senior's real GPS trace during the walk (GeoJSON LineString, same
-- [lng,lat] shape as routes.path, no per-point timestamps — a simple
-- progressive-draw replay, not a time-accurate scrubber). Captured off the
-- same watchPosition tick useDriftDetector already runs, flushed
-- periodically through the walk (not just at the end) so a mid-walk
-- connection loss still leaves most of the route persisted — used for
-- diary playback and, per SHINE-tracker/GPS.md, real context on a tier2
-- alert map. No extra RLS gate: same visibility as the rest of the row.
create table walk_sessions (
  id uuid primary key default gen_random_uuid(),
  senior_id uuid not null references seniors(id) on delete cascade,
  route_id uuid not null references routes(id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  status text not null default 'active' check (status in ('active', 'completed', 'abandoned')),
  actual_path jsonb not null default '{"type": "LineString", "coordinates": []}'::jsonb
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
  -- 'safe_nav': senior tapped "Take me somewhere safe" — a third option
  -- alongside 'ok'/'help' on the same check-in screen, not a variant of
  -- either. Goes straight to tier 2 (no 60s fail-safe delay — the senior is
  -- already taking deliberate action, not silently unresponsive) but
  -- AlertsPage renders it calmer/informational, not "needs check" urgent.
  tier1_response text check (tier1_response in ('ok', 'help', 'safe_nav')),
  tier2_notified_at timestamptz,
  resolved_at timestamptz,
  -- Which safe_locations row the senior was directed to, for the
  -- caregiver's context ("heading to: Yishun MRT") — null for every other
  -- tier1_response value.
  safe_location_id uuid references safe_locations(id) on delete set null
);

alter table caregivers enable row level security;
alter table seniors enable row level security;
alter table senior_caregivers enable row level security;
alter table pairing_tokens enable row level security;
alter table safe_locations enable row level security;
alter table landmarks enable row level security;
alter table routes enable row level security;
alter table route_notes enable row level security;
alter table route_recordings enable row level security;
alter table walk_sessions enable row level security;
alter table drift_events enable row level security;

-- Caregivers: can read/update their own row.
create policy "caregiver self" on caregivers
  for all using (id = auth.uid());
-- anon (senior device) needs to read a linked caregiver's name/phone for the
-- direct-call fallback — same open-by-obscurity model as "anon reads senior"
-- above (senior_id/caregiver linkage is the secret, not a real auth check).
create policy "anon reads caregivers" on caregivers
  for select to anon using (true);

-- senior_caregivers: a caregiver sees/manages only their own links.
create policy "caregiver sees own links" on senior_caregivers
  for all using (caregiver_id = auth.uid());
-- anon (senior device) needs this to discover which caregiver(s) are linked
-- to itself, to then read their name/phone for the direct-call fallback.
create policy "anon reads senior_caregivers" on senior_caregivers
  for select to anon using (true);

-- Seniors: readable by a linked caregiver; anon can read (senior app needs its own name/id).
create policy "linked caregiver reads senior" on seniors
  for select using (
    exists (select 1 from senior_caregivers sc where sc.senior_id = seniors.id and sc.caregiver_id = auth.uid())
  );
create policy "anon reads senior" on seniors
  for select to anon using (true);
create policy "linked caregiver inserts senior" on seniors
  for insert to authenticated with check (true);
create policy "linked caregiver updates senior" on seniors
  for update using (
    exists (select 1 from senior_caregivers sc where sc.senior_id = seniors.id and sc.caregiver_id = auth.uid())
  );
-- No UI wires this up yet (no "Delete senior" button exists) — this only
-- closes the RLS gap. Deleting a senior cascades to ALL of their data:
-- senior_caregivers, pairing_tokens, routes (+ route_notes), walk_sessions
-- (+ drift_events), route_recordings, landmarks. Any future "Delete senior"
-- button should have a real confirmation step given that blast radius.
create policy "linked caregiver deletes senior" on seniors
  for delete using (
    exists (select 1 from senior_caregivers sc where sc.senior_id = seniors.id and sc.caregiver_id = auth.uid())
  );

-- pairing_tokens: caregiver creates/reads tokens for their own seniors; anon can redeem (select+update) by token.
create policy "caregiver manages own pairing tokens" on pairing_tokens
  for all using (
    exists (select 1 from senior_caregivers sc where sc.senior_id = pairing_tokens.senior_id and sc.caregiver_id = auth.uid())
  );
create policy "anon redeems pairing token" on pairing_tokens
  for select to anon using (true);
create policy "anon marks token redeemed" on pairing_tokens
  for update to anon using (true);

-- safe_locations: global, not senior-scoped — any authenticated caregiver
-- manages the shared pool; anon (senior device) only needs read access to
-- compute the nearest one client-side.
create policy "caregiver manages safe_locations" on safe_locations
  for all to authenticated using (true) with check (true);
create policy "anon reads safe_locations" on safe_locations
  for select to anon using (true);

-- landmarks: same anon/caregiver split as route_recordings/walk_sessions —
-- anon (senior device, no login) can't be scoped tighter than "any anon
-- request," caregiver access scoped via senior_caregivers as usual.
create policy "anon manages landmarks" on landmarks
  for all to anon using (true) with check (true);
create policy "caregiver manages landmarks" on landmarks
  for all using (
    exists (select 1 from senior_caregivers sc where sc.senior_id = landmarks.senior_id and sc.caregiver_id = auth.uid())
  );

-- Routes / route_notes: caregiver manages their seniors' routes; anon (senior app) reads only.
create policy "caregiver manages routes" on routes
  for all using (
    exists (select 1 from senior_caregivers sc where sc.senior_id = routes.senior_id and sc.caregiver_id = auth.uid())
  );
create policy "anon reads routes" on routes
  for select to anon using (true);

create policy "caregiver manages route_notes" on route_notes
  for all using (
    exists (
      select 1 from routes r
      join senior_caregivers sc on sc.senior_id = r.senior_id
      where r.id = route_notes.route_id and sc.caregiver_id = auth.uid()
    )
  );
create policy "anon reads route_notes" on route_notes
  for select to anon using (true);

-- route_recordings: same anon/caregiver split as walk_sessions/drift_events
-- below — anon (senior device) has no login so can't be scoped tighter than
-- "any anon request," caregiver access is scoped via senior_caregivers same
-- as everywhere else.
create policy "anon manages route_recordings" on route_recordings
  for all to anon using (true) with check (true);
create policy "caregiver manages route_recordings" on route_recordings
  for all using (
    exists (select 1 from senior_caregivers sc where sc.senior_id = route_recordings.senior_id and sc.caregiver_id = auth.uid())
  );

-- walk_sessions / drift_events: anon (senior app) can insert/update its own walk;
-- linked caregiver can read/resolve, and can also create one for their own
-- senior (screen 4's "Send test alert" demo trigger; also generally useful
-- for a caregiver manually logging a concern later). Added 2026-07-25.
create policy "anon manages walk_sessions" on walk_sessions
  for all to anon using (true) with check (true);
create policy "caregiver reads walk_sessions" on walk_sessions
  for select using (
    exists (select 1 from senior_caregivers sc where sc.senior_id = walk_sessions.senior_id and sc.caregiver_id = auth.uid())
  );
create policy "caregiver creates walk_sessions" on walk_sessions
  for insert to authenticated with check (
    exists (select 1 from senior_caregivers sc where sc.senior_id = walk_sessions.senior_id and sc.caregiver_id = auth.uid())
  );

create policy "anon manages drift_events" on drift_events
  for all to anon using (true) with check (true);
create policy "caregiver reads/resolves drift_events" on drift_events
  for select using (
    exists (
      select 1 from walk_sessions ws
      join senior_caregivers sc on sc.senior_id = ws.senior_id
      where ws.id = drift_events.walk_session_id and sc.caregiver_id = auth.uid()
    )
  );
create policy "caregiver creates drift_events" on drift_events
  for insert to authenticated with check (
    exists (
      select 1 from walk_sessions ws
      join senior_caregivers sc on sc.senior_id = ws.senior_id
      where ws.id = drift_events.walk_session_id and sc.caregiver_id = auth.uid()
    )
  );
create policy "caregiver updates drift_events" on drift_events
  for update using (
    exists (
      select 1 from walk_sessions ws
      join senior_caregivers sc on sc.senior_id = ws.senior_id
      where ws.id = drift_events.walk_session_id and sc.caregiver_id = auth.uid()
    )
  );
