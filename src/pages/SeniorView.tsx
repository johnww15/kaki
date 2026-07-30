import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase, supabaseUrl, supabaseAnonKey } from '../lib/supabase';
import { getPairedSeniorId, getWalkSession, setWalkSession, clearWalkSession } from '../lib/senior';
import { useRouteRecorder, type LngLat } from '../hooks/useRouteRecorder';
import { createLandmark, attachLandmarksToRecording } from '../lib/landmarks';
import { useDriftDetector, type RoutePath, type StopPoint } from '../hooks/useDriftDetector';
import { escalateStaleDriftEvents } from '../lib/driftEscalation';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { type CaregiverContact, getCachedCaregiverContacts, fetchAndCacheCaregiverContacts } from '../lib/caregiverContact';
import { getPendingResponse, setPendingResponse, clearPendingResponse } from '../lib/pendingResponse';
import { loadSafeLocations, findNearestSafeLocation, safeNavUrl } from '../lib/safeLocations';
import { CheckInScreen } from '../components/walk/CheckInScreen';
import { HelpFailsafeIndicator } from '../components/walk/HelpFailsafeIndicator';

const ESCALATION_POLL_MS = 8_000;

type Route = { id: string; name: string };
type RouteNote = {
  id: string;
  step_order: number;
  landmark: string;
  instruction: string;
  applies_near_lat: number | null;
  applies_near_lng: number | null;
};
type PendingDrift = { id: string; tier: number; resolved_at: string | null; tier1_responded_at: string | null; tier1_response: 'ok' | 'help' | null };

function arrowFor(instruction: string) {
  const lower = instruction.toLowerCase();
  if (lower.includes('left')) return '←';
  if (lower.includes('right')) return '→';
  return '↑';
}

export function SeniorView() {
  const seniorId = getPairedSeniorId();
  const [name, setName] = useState<string | null>(null);
  const [routes, setRoutes] = useState<Route[] | null>(null);
  const [routeId, setRouteId] = useState<string | null>(null);
  const [routeName, setRouteName] = useState<string | null>(null);
  const [notes, setNotes] = useState<RouteNote[] | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [driftEventId, setDriftEventId] = useState<string | null>(null);
  const [walkSessionId, setWalkSessionId] = useState<string | null>(null);
  const [walkStarted, setWalkStarted] = useState(false);
  const [routePath, setRoutePath] = useState<RoutePath | null>(null);
  // Help-request fail-safe (SHINE-tracker/DECISIONS.md): tapping "I need
  // help" doesn't fire tier 2 immediately — a 60s window opens, shown here as
  // a pulsing indicator over the normal walking screen, before it auto-fires.
  const [helpPendingId, setHelpPendingId] = useState<string | null>(null);
  const [actionSheetOpen, setActionSheetOpen] = useState(false);
  const resumeChecked = useRef(false);

  const recorder = useRouteRecorder(seniorId);
  const [recordingMode, setRecordingMode] = useState(false);
  const [justFinishedCount, setJustFinishedCount] = useState<number | null>(null);
  // Held between Stop and naming the recording's start/destination point —
  // same flow as SeniorRoutesTab's caregiver side, see SHINE-tracker/GPS.md.
  const [awaitingLandmarks, setAwaitingLandmarks] = useState<{
    recordingId: string;
    startPoint: LngLat | null;
    endPoint: LngLat | null;
    pointCount: number;
  } | null>(null);
  const [startLandmarkName, setStartLandmarkName] = useState('');
  const [destinationLandmarkName, setDestinationLandmarkName] = useState('');
  const [landmarkError, setLandmarkError] = useState<string | null>(null);
  const [savingLandmarks, setSavingLandmarks] = useState(false);

  const isOnline = useOnlineStatus();
  const [caregiverContacts, setCaregiverContacts] = useState<CaregiverContact[]>([]);

  // An unfinished recording should surface regardless of which screen the
  // senior would otherwise land on, same as the walk-session resume logic —
  // they shouldn't have to remember to tap back into "record a walk".
  useEffect(() => {
    if (recorder.status === 'pending-resume') setRecordingMode(true);
  }, [recorder.status]);

  async function handleStopRecording() {
    const { recordingId, pointCount, startPoint, endPoint } = await recorder.stop();
    if (!recordingId) return;
    setAwaitingLandmarks({ recordingId, startPoint, endPoint, pointCount });
    setStartLandmarkName('');
    setDestinationLandmarkName('');
    setLandmarkError(null);
  }

  async function handleSaveLandmarkNames(e: FormEvent) {
    e.preventDefault();
    if (!awaitingLandmarks || !seniorId) return;
    const { recordingId, startPoint, endPoint, pointCount } = awaitingLandmarks;
    if (!startPoint || !endPoint) return;
    setLandmarkError(null);
    setSavingLandmarks(true);
    try {
      const startId = await createLandmark(seniorId, startPoint[1], startPoint[0], startLandmarkName);
      const destId = await createLandmark(seniorId, endPoint[1], endPoint[0], destinationLandmarkName);
      await attachLandmarksToRecording(recordingId, startId, destId);
      setAwaitingLandmarks(null);
      setJustFinishedCount(pointCount);
    } catch (err) {
      setLandmarkError(err instanceof Error ? err.message : 'Could not save start/destination names');
    } finally {
      setSavingLandmarks(false);
    }
  }

  useEffect(() => {
    if (!seniorId) return;

    supabase
      .from('seniors')
      .select('name')
      .eq('id', seniorId)
      .single()
      .then(({ data }) => setName(data?.name ?? null));

    // A senior can have several saved routes (README's Route[]) — fetch the
    // full list so the picker screen below can offer all of them, not just
    // whichever one happened to be created first.
    function loadRoutes() {
      supabase
        .from('routes')
        .select('id, name')
        .eq('senior_id', seniorId as string)
        .order('created_at')
        .then(({ data }) => setRoutes(data ?? []));
    }
    loadRoutes();

    // Without this, a route the caregiver promotes/adds while this tab is
    // already open never shows up on the "Pick a walk" screen until a full
    // reload — same gap RoutesPage/SeniorRoutesTab already closed for
    // route_recordings. Needs `routes` added to the supabase_realtime
    // publication as its own manual step (RLS alone doesn't enable it).
    const routesChannel = supabase
      .channel(`senior_routes_${seniorId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'routes', filter: `senior_id=eq.${seniorId}` }, loadRoutes)
      .subscribe();

    // Cached immediately so the direct-call fallback still works even if
    // this load happens fully offline; refetched fresh whenever there's a
    // network to keep it current (e.g. caregiver adds a phone later).
    setCaregiverContacts(getCachedCaregiverContacts());
    fetchAndCacheCaregiverContacts(seniorId).then(setCaregiverContacts);

    return () => {
      supabase.removeChannel(routesChannel);
    };
  }, [seniorId]);

  // Retries a check-in response that failed to send earlier (network was
  // down) — checked once on load (covers "came back online while the tab
  // was closed") and again the instant the browser reports connectivity
  // returning. No continuous background timer: at most one response is
  // ever pending, so there's nothing to poll for in between.
  async function retryPendingResponse() {
    const pending = getPendingResponse();
    if (!pending) return;

    // 'help' only marks the fail-safe window as started here — the tier-2
    // write itself happens later, via "Send now"/the 60s expiry, same as the
    // live (non-retry) path in handleNeedHelp below.
    const update =
      pending.response === 'ok'
        ? { tier1_responded_at: pending.timestamp, tier1_response: 'ok' as const, resolved_at: pending.timestamp }
        : { tier1_responded_at: pending.timestamp, tier1_response: 'help' as const };

    const { error } = await supabase.from('drift_events').update(update).eq('id', pending.driftEventId);
    if (!error) {
      clearPendingResponse();
      if (pending.response === 'help') setHelpPendingId(pending.driftEventId);
    }
  }

  useEffect(() => {
    if (!seniorId) return;
    retryPendingResponse();
    window.addEventListener('online', retryPendingResponse);
    return () => window.removeEventListener('online', retryPendingResponse);
  }, [seniorId]);

  async function loadRouteNotes(id: string) {
    const [{ data: route }, { data: routeNotes }] = await Promise.all([
      supabase.from('routes').select('name, path').eq('id', id).single(),
      supabase
        .from('route_notes')
        .select('id, step_order, landmark, instruction, applies_near_lat, applies_near_lng')
        .eq('route_id', id)
        .order('step_order'),
    ]);
    setRouteName(route?.name ?? null);
    // Routes recorded before the GPS.md path feature (or old text-only
    // "+ Add route" flow) have no path — graceful degradation, detection
    // stays off and "Simulate drift" remains the only trigger.
    const path = route?.path as RoutePath | null;
    setRoutePath(path && path.coordinates?.length >= 2 ? path : null);
    setNotes(routeNotes ?? []);
  }

  // Resume an in-progress walk after a refresh/reload — a walk_session is
  // only ever created by handleStartWalk below (the senior's deliberate "Start
  // walk" tap), not on every page visit, so on load we just check
  // localStorage for one already in flight (and which route it was on).
  useEffect(() => {
    if (!seniorId || resumeChecked.current) return;
    resumeChecked.current = true;
    const saved = getWalkSession();
    if (saved) {
      setWalkSessionId(saved.walkSessionId);
      setRouteId(saved.routeId);
      setStepIndex(saved.stepIndex);
      setWalkStarted(true);
      loadRouteNotes(saved.routeId);
      resumePendingDrift(saved.walkSessionId);
    }
  }, [seniorId]);

  // GPS.md "Resume after reload": trust the DB, not in-memory state, for
  // whatever check-in/fail-safe was mid-flight when the page reloaded.
  async function resumePendingDrift(sessionId: string) {
    const { data } = await supabase
      .from('drift_events')
      .select('id, tier, resolved_at, tier1_responded_at, tier1_response')
      .eq('walk_session_id', sessionId)
      .eq('tier', 1)
      .is('resolved_at', null)
      .order('detected_at', { ascending: false })
      .limit(1)
      .maybeSingle<PendingDrift>();
    if (!data) return;

    if (data.tier1_response === 'help' && data.tier1_responded_at) {
      setHelpPendingId(data.id);
    } else if (!data.tier1_responded_at) {
      setDriftEventId(data.id);
      setCheckInOpen(true);
    }
    // Either branch may already be past its window (e.g. reloaded after a
    // long time away) — the escalation poll effect below runs immediately on
    // mount too and will resolve that in one tick rather than duplicating
    // the "is it stale" check here.
  }

  // Keep localStorage's step in sync while a walk is in progress, so a
  // refresh mid-walk resumes at the right stop (and right route) instead of
  // restarting.
  useEffect(() => {
    if (!walkSessionId || !routeId || !walkStarted) return;
    setWalkSession({ walkSessionId, routeId, stepIndex });
  }, [walkSessionId, routeId, stepIndex, walkStarted]);

  const handleDrift = useCallback((eventId: string) => {
    setDriftEventId(eventId);
    setCheckInOpen(true);
  }, []);

  // Geofence-style auto-arrival at the current stop's pin (see chat
  // deliberation) — null when the step doesn't exist yet or has no pin
  // (legacy note), in which case the arrival check inside useDriftDetector
  // just no-ops and manual tap remains the only way to advance.
  const nextStopPoint = useMemo<StopPoint | null>(() => {
    const current = notes?.[stepIndex];
    if (!current || current.applies_near_lat === null || current.applies_near_lng === null) return null;
    return { lat: current.applies_near_lat, lng: current.applies_near_lng };
  }, [notes, stepIndex]);

  const handleArrive = useCallback(() => {
    setStepIndex((i) => i + 1);
  }, []);

  // Paused while a check-in/fail-safe is already in flight (avoids a second
  // tier-1 firing on top of an unresolved one) — re-arms automatically once
  // resolved, since `enabled` flips back to true and useDriftDetector's
  // effect re-runs fresh (see its own comment on why that's safe).
  useDriftDetector({
    enabled:
      walkStarted &&
      !recordingMode &&
      !checkInOpen &&
      !helpPendingId &&
      notes !== null &&
      stepIndex < (notes?.length ?? 0),
    routePath,
    walkSessionId,
    onDrift: handleDrift,
    nextStopPoint,
    onArrive: handleArrive,
  });

  // Fail-safe timer + tier1 silent-timeout, both handled the same way: poll
  // a global sweep (also run from AlertsPage, so the caregiver side catches
  // it even if this tab is closed) then re-sync local UI state from
  // whichever row is currently active here. Runs once immediately on
  // entering either state (covers already-stale rows on resume) plus every
  // ESCALATION_POLL_MS while pending.
  useEffect(() => {
    const activeId = driftEventId ?? helpPendingId;
    if (!activeId) return;

    let cancelled = false;
    async function tick() {
      await escalateStaleDriftEvents();
      const { data } = await supabase.from('drift_events').select('tier, resolved_at').eq('id', activeId).single();
      if (cancelled || !data) return;
      if (data.tier === 2 || data.resolved_at) {
        setCheckInOpen(false);
        setDriftEventId(null);
        setHelpPendingId(null);
        setActionSheetOpen(false);
      }
    }
    tick();
    const interval = window.setInterval(tick, ESCALATION_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [driftEventId, helpPendingId]);

  // Mark the walk complete once the senior reaches the end — fires once,
  // guarded by walkSessionId/notes not changing again after arrival.
  useEffect(() => {
    if (!walkSessionId || !notes || notes.length === 0 || stepIndex < notes.length) return;
    // A normal supabase-js call here is a plain fetch — if the senior
    // reloads/closes the page right after arriving, the browser can abort
    // that in-flight request before it lands, permanently stranding the
    // walk as "In progress" in the diary even though it really finished
    // (reproduced directly: immediate reload loses it, a couple seconds'
    // delay doesn't). `keepalive: true` is the browser's own mechanism for
    // "finish this request even if the page is being torn down right now"
    // — built for exactly this (same trick as analytics beacons) — so hit
    // PostgREST directly instead of through the query builder, which has no
    // way to pass fetch options through.
    fetch(`${supabaseUrl}/rest/v1/walk_sessions?id=eq.${walkSessionId}`, {
      method: 'PATCH',
      keepalive: true,
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ ended_at: new Date().toISOString(), status: 'completed' }),
    }).catch(() => {});
    // Walk is over — clear the resume pointer so the next load asks to
    // start fresh instead of resuming a finished walk.
    clearWalkSession();
  }, [stepIndex, notes, walkSessionId]);

  // The senior's deliberate "start walking now" moment — the only place a
  // walk_sessions row gets created, replacing the old auto-create-on-load
  // effect that flooded the diary with one orphaned row per page refresh.
  // Takes the route the senior just picked (a senior can have several saved
  // routes to choose from, not just one).
  async function handleStartWalk(route: Route) {
    if (!seniorId) return;
    const { data, error } = await supabase
      .from('walk_sessions')
      .insert({ senior_id: seniorId, route_id: route.id })
      .select('id')
      .single();
    if (error || !data) return;
    setWalkSessionId(data.id);
    setRouteId(route.id);
    setStepIndex(0);
    setWalkStarted(true);
    await loadRouteNotes(route.id);
    setWalkSession({ walkSessionId: data.id, routeId: route.id, stepIndex: 0 });
  }

  // The completion effect above already clears the localStorage resume
  // pointer once a walk finishes, but never resets in-memory state — without
  // this, the senior was stuck on "You've arrived!" until a full page reload
  // (only the reload path re-checks localStorage and falls through to the
  // route picker). Bug: no in-session way back to picking another walk.
  function handleResetWalk() {
    setWalkStarted(false);
    setWalkSessionId(null);
    setRouteId(null);
    setRouteName(null);
    setNotes(null);
    setRoutePath(null);
    setStepIndex(0);
  }

  // Manual demo trigger for Tier 1 stands in for GPS-based drift detection.
  // Writes a real drift_event (tier 1) against the walk's own session — a
  // genuine, if manually-triggered, slice of the DriftEvent lifecycle.
  async function handleSimulateDrift() {
    if (!seniorId || !routeId) return;

    // Normally the walk has already been started (handleStartWalk), so a
    // session id already exists — this fallback only covers the demo case
    // of simulating drift without going through the Start walk tap.
    let sessionId = walkSessionId;
    if (!sessionId) {
      const { data, error } = await supabase
        .from('walk_sessions')
        .insert({ senior_id: seniorId, route_id: routeId })
        .select('id')
        .single();
      const activeRouteId = routeId;
      if (error || !data || !activeRouteId) return;
      sessionId = data.id;
      setWalkSessionId(sessionId);
      setWalkStarted(true);
      if (sessionId) setWalkSession({ walkSessionId: sessionId, routeId: activeRouteId, stepIndex });
    }

    const { data: event, error } = await supabase
      .from('drift_events')
      .insert({ walk_session_id: sessionId, tier: 1, duration_off_route_seconds: 60 })
      .select('id')
      .single();
    if (error || !event) return;

    setDriftEventId(event.id);
    setCheckInOpen(true);
  }

  // Both responses dismiss the check-in regardless of whether the write
  // below actually succeeds — a senior who just tapped a response shouldn't
  // be stuck staring at a spinner/error. What used to happen on failure was
  // *nothing*: the write silently vanished with no record anywhere. Now a
  // failed write is queued (see lib/pendingResponse.ts) and retried once
  // connectivity returns, instead of being lost.
  async function handleFine() {
    if (driftEventId) {
      const timestamp = new Date().toISOString();
      const { error } = await supabase
        .from('drift_events')
        .update({ tier1_responded_at: timestamp, tier1_response: 'ok', resolved_at: timestamp })
        .eq('id', driftEventId);
      if (error) setPendingResponse({ driftEventId, response: 'ok', timestamp });
    }
    setDriftEventId(null);
    setCheckInOpen(false);
  }

  // A third, parallel check-in option (not a variant of "I need help") —
  // opens directions to the nearest saved safe location immediately (no
  // 60s fail-safe delay, unlike handleNeedHelp: the senior is already
  // taking deliberate action, not silently unresponsive), and still tells
  // the caregiver — straight to tier 2, but AlertsPage renders it calmer/
  // informational via tier1_response === 'safe_nav', not "needs check".
  async function handleTakeSafe() {
    if (!driftEventId) return;
    // Open the tab synchronously on the click itself — browsers drop the
    // click's user-activation flag by the time the awaits below resolve, so
    // window.open() called after them is silently blocked (no error, no tab).
    const navTab = window.open('', '_blank');
    let nearestId: string | null = null;
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 8000 })
      );
      const { latitude, longitude } = position.coords;
      const locations = await loadSafeLocations();
      const nearest = findNearestSafeLocation(latitude, longitude, locations);
      if (nearest) {
        nearestId = nearest.id;
        if (navTab) navTab.location.href = safeNavUrl(latitude, longitude, nearest.lat, nearest.lng);
      } else {
        navTab?.close();
      }
    } catch {
      // No current position (permission denied/timeout) — nothing to open
      // directions to, but the caregiver still gets told below.
      navTab?.close();
    }

    const timestamp = new Date().toISOString();
    await supabase
      .from('drift_events')
      .update({ tier: 2, tier1_response: 'safe_nav', tier1_responded_at: timestamp, tier2_notified_at: timestamp, safe_location_id: nearestId })
      .eq('id', driftEventId);

    setDriftEventId(null);
    setCheckInOpen(false);
  }

  // Help-request fail-safe (DECISIONS.md, locked 2026-07-25): tapping "I
  // need help" does NOT fire tier 2 immediately. It opens a 60s window —
  // senior returns to the normal walking screen with a pulsing indicator, no
  // countdown — during which they can cancel or send now. No action within
  // 60s auto-escalates (handled by the escalation poll effect below).
  async function handleNeedHelp() {
    if (driftEventId) {
      const timestamp = new Date().toISOString();
      const { error } = await supabase
        .from('drift_events')
        .update({ tier1_responded_at: timestamp, tier1_response: 'help' })
        .eq('id', driftEventId);
      if (error) setPendingResponse({ driftEventId, response: 'help', timestamp });
      setHelpPendingId(driftEventId);
    }
    setDriftEventId(null);
    setCheckInOpen(false);
  }

  async function handleSendNow() {
    if (!helpPendingId) return;
    await supabase
      .from('drift_events')
      .update({ tier: 2, tier2_notified_at: new Date().toISOString() })
      .eq('id', helpPendingId);
    setHelpPendingId(null);
    setActionSheetOpen(false);
  }

  // "I'm okay" after all — downgrades the pending 'help' response to a
  // resolved 'ok', same end state as a normal Fine tap on tier 1.
  async function handleCancelHelp() {
    if (!helpPendingId) return;
    const timestamp = new Date().toISOString();
    await supabase
      .from('drift_events')
      .update({ tier1_response: 'ok', resolved_at: timestamp })
      .eq('id', helpPendingId);
    setHelpPendingId(null);
    setActionSheetOpen(false);
  }

  if (!seniorId) {
    return (
      <section id="senior" className="page senior-scale">
        <h1>Kaki</h1>
        <p>This device isn't paired yet — ask your caregiver for a pairing link.</p>
      </section>
    );
  }

  if (recordingMode) {
    if (awaitingLandmarks) {
      return (
        <section id="senior" className="phone-screen senior-scale">
          <div />
          <form onSubmit={handleSaveLandmarkNames} className="walk-middle" style={{ width: '100%', gap: 16 }}>
            <p className="walk-instruction">Name this walk</p>
            <label className="field">
              <span>Start point</span>
              <input
                type="text"
                value={startLandmarkName}
                onChange={(e) => setStartLandmarkName(e.target.value)}
                placeholder="Home"
                required
              />
            </label>
            <label className="field">
              <span>Destination</span>
              <input
                type="text"
                value={destinationLandmarkName}
                onChange={(e) => setDestinationLandmarkName(e.target.value)}
                placeholder="Market"
                required
              />
            </label>
            {landmarkError && <p className="error">{landmarkError}</p>}
            <button type="submit" className="btn-senior-primary" disabled={savingLandmarks}>
              Save
            </button>
          </form>
        </section>
      );
    }

    if (justFinishedCount !== null) {
      return (
        <section id="senior" className="phone-screen senior-scale">
          <div />
          <div className="walk-middle">
            <p className="walk-instruction">Recording saved</p>
            <p className="walk-landmark">{justFinishedCount} points captured. Your caregiver can review it.</p>
          </div>
          <button
            type="button"
            className="btn-senior-primary"
            onClick={() => {
              setJustFinishedCount(null);
              setRecordingMode(false);
            }}
          >
            Back to walks
          </button>
        </section>
      );
    }

    if (recorder.status === 'pending-resume') {
      return (
        <section id="senior" className="phone-screen senior-scale">
          <div />
          <div className="walk-middle">
            <p className="walk-instruction">Unfinished recording</p>
            <p className="walk-landmark">{recorder.pointCount} points captured so far. Resume it, or discard it?</p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%' }}>
            <button type="button" className="btn-senior-primary" onClick={recorder.resume}>
              Resume
            </button>
            <button
              type="button"
              className="btn-quiet"
              onClick={() => {
                recorder.discard();
                setRecordingMode(false);
              }}
            >
              Discard
            </button>
          </div>
        </section>
      );
    }

    return (
      <section id="senior" className="phone-screen senior-scale">
        <div />
        <div className="walk-middle">
          <p className="walk-instruction">{recorder.status === 'recording' ? 'Recording…' : 'Record a new walk'}</p>
          <p className="walk-landmark">
            {recorder.status === 'recording' ? `${recorder.pointCount} points captured.` : 'Walk your usual route — your caregiver can label it afterward.'}
          </p>
          {recorder.error && <p className="error">{recorder.error}</p>}
        </div>
        {recorder.status === 'recording' ? (
          <button type="button" className="btn-senior-danger" onClick={handleStopRecording}>
            Stop recording
          </button>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%' }}>
            <button type="button" className="btn-senior-primary" onClick={recorder.start}>
              Start recording
            </button>
            <button type="button" className="btn-quiet" onClick={() => setRecordingMode(false)}>
              Back to walks
            </button>
          </div>
        )}
      </section>
    );
  }

  if (routes === null) {
    return (
      <section id="senior" className="page senior-scale">
        <h1>Kaki</h1>
        <p>Loading…</p>
      </section>
    );
  }

  if (routes.length === 0) {
    return (
      <section id="senior" className="page senior-scale stack">
        <h1>Kaki</h1>
        <p>Hi{name ? `, ${name}` : ''}. No route set up yet — ask your caregiver to add one.</p>
        <button type="button" className="btn-quiet" onClick={() => setRecordingMode(true)}>
          Or, record a new walk for your caregiver
        </button>
      </section>
    );
  }

  // Senior picks which of their saved routes to walk today — a senior can
  // have several, not just one. No memory/recommendation of past picks yet;
  // that's future work once there's enough walk history to suggest from.
  if (!walkStarted) {
    return (
      <section id="senior" className="phone-screen senior-scale">
        <div />
        <div className="walk-middle" style={{ width: '100%' }}>
          <p className="walk-instruction">Pick a walk</p>
          <p className="walk-landmark">Ready when you are, {name ?? 'there'}.</p>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%' }}>
          {routes.map((route) => (
            <button key={route.id} type="button" className="btn-senior-primary" onClick={() => handleStartWalk(route)}>
              {route.name}
            </button>
          ))}
          <button type="button" className="btn-quiet" onClick={() => setRecordingMode(true)}>
            Record a new walk for your caregiver
          </button>
        </div>
      </section>
    );
  }

  if (notes === null) {
    return (
      <section id="senior" className="page senior-scale">
        <h1>Kaki</h1>
        <p>Loading…</p>
      </section>
    );
  }

  if (stepIndex >= notes.length) {
    return (
      <section id="senior" className="phone-screen senior-scale">
        <div />
        <div className="walk-middle">
          <p className="walk-instruction">You've arrived!</p>
          <p className="walk-landmark">Nice walk, {name ?? 'there'}.</p>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%' }}>
          <button type="button" className="btn-senior-primary" onClick={handleResetWalk}>
            Pick another walk
          </button>
          <Link to="/senior/diary" className="btn-quiet">
            View this week's walks
          </Link>
        </div>
      </section>
    );
  }

  if (checkInOpen) {
    return (
      <CheckInScreen
        onFine={handleFine}
        onNeedHelp={handleNeedHelp}
        onTakeSafe={handleTakeSafe}
        caregiverContact={caregiverContacts[0]}
        offline={!isOnline}
      />
    );
  }

  const current = notes[stepIndex];

  return (
    <>
      <section id="senior" className="phone-screen">
        <div className="walk-top">
          <span className="walk-progress-label">
            Stop {stepIndex + 1} of {notes.length}
          </span>
          {routeName && <span className="walk-route-name">{routeName}</span>}
          {!isOnline && <span className="badge badge-warning">No internet connection</span>}
        </div>

        <div className="walk-middle">
          <span className="walk-arrow">{arrowFor(current.instruction)}</span>
          <p className="walk-instruction">{current.instruction}</p>
          <p className="walk-landmark">{current.landmark}</p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
          <div className="step-dots">
            {notes.map((note, i) => (
              <span key={note.id} className={`step-dot${i === stepIndex ? ' active' : ''}`} />
            ))}
          </div>
          {nextStopPoint && <p className="info">Advances automatically as you get close — or tap below.</p>}
          {/* Manual override, kept alongside both real drift detection and
              auto-arrival (routePath/nextStopPoint != null) per DECISIONS.md
              — also the only trigger on routes with no recorded path or a
              pin-less legacy note (graceful degradation, see GPS.md). */}
          <div style={{ display: 'flex', gap: 20 }}>
            <button type="button" className="btn-quiet" onClick={() => setStepIndex((i) => i + 1)}>
              I've arrived at this stop
            </button>
            <button type="button" className="btn-quiet" onClick={handleSimulateDrift}>
              Simulate drift
            </button>
          </div>
        </div>
      </section>
      {helpPendingId && (
        <HelpFailsafeIndicator
          open={actionSheetOpen}
          onOpen={() => setActionSheetOpen(true)}
          onClose={() => setActionSheetOpen(false)}
          onSendNow={handleSendNow}
          onCancel={handleCancelHelp}
        />
      )}
    </>
  );
}
