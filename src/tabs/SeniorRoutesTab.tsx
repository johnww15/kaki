import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useRouteRecorder, type LngLat } from '../hooks/useRouteRecorder';
import { createLandmark, attachLandmarksToRecording } from '../lib/landmarks';
import { RouteMapCard } from '../components/route-map/RouteMapCard';
import { RecordingMapLabeler } from '../components/route-map/RecordingMapLabeler';
import { useSeniorDashboardContext } from '../pages/SeniorDashboardPage';

type GeoJsonLineString = { type: 'LineString'; coordinates: [number, number][] };
type Route = {
  id: string;
  senior_id: string;
  name: string;
  path: GeoJsonLineString | null;
  start_landmark_id: string | null;
  destination_landmark_id: string | null;
};
type RouteNote = {
  id: string;
  step_order: number;
  landmark: string;
  instruction: string;
  applies_near: string | null;
  applies_near_lat: number | null;
  applies_near_lng: number | null;
};
type RouteRecording = {
  id: string;
  senior_id: string;
  path: GeoJsonLineString | null;
  created_at: string;
  start_landmark_id: string | null;
  destination_landmark_id: string | null;
};
// Held between Stop and the caregiver/senior naming the recording's
// start/destination point — see SHINE-tracker/GPS.md. Endpoints come
// straight from useRouteRecorder.stop(), not a re-fetch.
type AwaitingLandmarks = { recordingId: string; startPoint: LngLat | null; endPoint: LngLat | null };

export function SeniorRoutesTab() {
  const { seniorId } = useSeniorDashboardContext();
  const [routes, setRoutes] = useState<Route[]>([]);
  const [recordings, setRecordings] = useState<RouteRecording[]>([]);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [promoteName, setPromoteName] = useState('');
  const [notes, setNotes] = useState<RouteNote[]>([]);

  const [landmark, setLandmark] = useState('');
  const [instruction, setInstruction] = useState('');
  const [appliesNear, setAppliesNear] = useState('');
  const [pinnedLat, setPinnedLat] = useState<number | null>(null);
  const [pinnedLng, setPinnedLng] = useState<number | null>(null);

  const [awaitingLandmarks, setAwaitingLandmarks] = useState<AwaitingLandmarks | null>(null);
  const [startLandmarkName, setStartLandmarkName] = useState('');
  const [destinationLandmarkName, setDestinationLandmarkName] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const recorder = useRouteRecorder(seniorId);

  useEffect(() => {
    setSelectedRouteId(null);
    setNotes([]);
    setPromotingId(null);
    loadRoutes(seniorId);
    loadRecordings(seniorId);

    // Without this, a recording made on the senior's own device (or by the
    // caregiver in another tab) never shows up here until something else
    // happens to force a refetch — same gap AlertsPage already closed for
    // drift_events. Scoped to this senior via `filter`, unlike AlertsPage's
    // unfiltered subscription, since this page is already senior-scoped.
    const channel = supabase
      .channel(`route_recordings_${seniorId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'route_recordings', filter: `senior_id=eq.${seniorId}` },
        () => loadRecordings(seniorId)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [seniorId]);

  async function loadRoutes(seniorId: string) {
    const { data, error } = await supabase
      .from('routes')
      .select('id, senior_id, name, path, start_landmark_id, destination_landmark_id')
      .eq('senior_id', seniorId)
      .order('created_at');
    if (error) {
      setError(error.message);
      return;
    }
    setRoutes(data ?? []);
  }

  async function loadRecordings(seniorId: string) {
    const { data, error } = await supabase
      .from('route_recordings')
      .select('id, senior_id, path, created_at, start_landmark_id, destination_landmark_id')
      .eq('senior_id', seniorId)
      .order('created_at');
    if (error) {
      setError(error.message);
      return;
    }
    setRecordings(data ?? []);
  }

  async function loadNotes(routeId: string) {
    const { data, error } = await supabase
      .from('route_notes')
      .select('id, step_order, landmark, instruction, applies_near, applies_near_lat, applies_near_lng')
      .eq('route_id', routeId)
      .order('step_order');
    if (error) setError(error.message);
    else setNotes(data ?? []);
  }

  function handleSelectRoute(route: Route) {
    setSelectedRouteId(route.id);
    setPinnedLat(null);
    setPinnedLng(null);
    loadNotes(route.id);
  }

  // Demo-only stand-in for the not-yet-built live recording capture UI
  // (start/stop + watchPosition, see GPS.md) — same "manual trigger against
  // real data" pattern as AlertsPage's "Send test alert (demo)" button.
  // Inserts a real route_recordings row with a plausible short path so the
  // promote/label flow can be exercised without needing the SQL editor.
  async function handleSimulateRecording() {
    setError(null);
    setBusy(true);

    const path = {
      type: 'LineString',
      coordinates: [
        [103.8198, 1.4382],
        [103.8201, 1.4384],
        [103.8205, 1.4387],
        [103.821, 1.439],
      ],
    };

    const { error } = await supabase.from('route_recordings').insert({ senior_id: seniorId, path });
    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }

    await loadRecordings(seniorId);
    setBusy(false);
  }

  // Stop hands back straight into naming the start/destination point (see
  // SHINE-tracker/GPS.md) — the recording only rejoins the visible pending
  // list once that's done, via handleSaveLandmarkNames below.
  async function handleStopRecording() {
    const { recordingId, startPoint, endPoint } = await recorder.stop();
    if (!recordingId) return;
    setAwaitingLandmarks({ recordingId, startPoint, endPoint });
    setStartLandmarkName('');
    setDestinationLandmarkName('');
  }

  async function handleSaveLandmarkNames(e: FormEvent) {
    e.preventDefault();
    if (!awaitingLandmarks) return;
    const { recordingId, startPoint, endPoint } = awaitingLandmarks;
    if (!startPoint || !endPoint) return;
    setError(null);
    setBusy(true);
    try {
      const startId = await createLandmark(seniorId, startPoint[1], startPoint[0], startLandmarkName);
      const destId = await createLandmark(seniorId, endPoint[1], endPoint[0], destinationLandmarkName);
      await attachLandmarksToRecording(recordingId, startId, destId);
      setAwaitingLandmarks(null);
      await loadRecordings(seniorId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save start/destination names');
    } finally {
      setBusy(false);
    }
  }

  // Same reasoning as handleStopRecording above: discard() deletes the
  // underlying row but has no way to know about (or update) this page's own
  // `recordings` list — without this, a discarded recording that had
  // already been fetched into the pending list (e.g. after a reload) stays
  // behind as a stale, already-deleted phantom card.
  async function handleDiscardRecording() {
    await recorder.discard();
    await loadRecordings(seniorId);
  }

  // Turns a pending GPS recording into a real, usable route — copies the
  // recorded path across, then drops straight into the existing note editor
  // so the caregiver can label it. The recording is deleted right after —
  // once promoted, the pending row has no further purpose and leaving it
  // around looked like unfinished work sitting next to its own finished
  // route (user-reported 2026-07-29). Best-effort: if the delete fails, the
  // route still exists and the recording just needs manual cleanup.
  async function handlePromote(e: FormEvent, recording: RouteRecording) {
    e.preventDefault();
    setError(null);
    setBusy(true);

    const { data, error } = await supabase
      .from('routes')
      .insert({
        senior_id: seniorId,
        name: promoteName,
        path: recording.path,
        start_landmark_id: recording.start_landmark_id,
        destination_landmark_id: recording.destination_landmark_id,
      })
      .select('id, senior_id, name, path, start_landmark_id, destination_landmark_id')
      .single();
    if (error || !data) {
      setError(error?.message ?? 'Could not create route from this recording');
      setBusy(false);
      return;
    }

    await supabase.from('route_recordings').delete().eq('id', recording.id);

    setRoutes((prev) => [...prev, data]);
    setRecordings((prev) => prev.filter((r) => r.id !== recording.id));
    setSelectedRouteId(data.id);
    setNotes([]);
    setPromotingId(null);
    setPromoteName('');
    setBusy(false);
  }

  async function handleDeleteRecording(recordingId: string) {
    setError(null);
    const { error } = await supabase.from('route_recordings').delete().eq('id', recordingId);
    if (error) {
      setError(error.message);
      return;
    }
    setRecordings((prev) => prev.filter((r) => r.id !== recordingId));
  }

  // All four fields mandatory for data clarity (user direction 2026-07-26) —
  // enforced here as well as via the form's `required`/disabled-submit below,
  // since a route note is meaningless to the senior-facing walking screen
  // without a clear landmark+instruction, and to the drift detector without a
  // real map pin to check position against.
  const canSubmitNote = landmark.trim() !== '' && instruction.trim() !== '' && appliesNear.trim() !== '' && pinnedLat !== null && pinnedLng !== null;

  async function handleAddNote(e: FormEvent) {
    e.preventDefault();
    if (!selectedRouteId || !canSubmitNote) return;
    setError(null);
    setBusy(true);

    const { error } = await supabase.from('route_notes').insert({
      route_id: selectedRouteId,
      step_order: notes.length + 1,
      landmark,
      instruction,
      applies_near: appliesNear || null,
      applies_near_lat: pinnedLat,
      applies_near_lng: pinnedLng,
    });
    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }

    setLandmark('');
    setInstruction('');
    setAppliesNear('');
    setPinnedLat(null);
    setPinnedLng(null);
    await loadNotes(selectedRouteId);
    setBusy(false);
  }

  const selectedRoute = routes.find((r) => r.id === selectedRouteId);

  return (
    <div style={{ marginTop: 16 }}>
      {(error || recorder.error) && <p className="error">{error ?? recorder.error}</p>}

      {recorder.status === 'pending-resume' && (
        <div className="card" style={{ marginBottom: 16, maxWidth: 400 }}>
          <p className="info" style={{ marginBottom: 12 }}>
            You have an unfinished recording ({recorder.pointCount} points) — resume it, or discard it?
          </p>
          <div className="link-row">
            <button type="button" className="btn btn-sm" onClick={recorder.resume}>
              Resume
            </button>
            <button type="button" className="btn-link" onClick={handleDiscardRecording}>
              Discard
            </button>
          </div>
        </div>
      )}

      {recorder.status === 'recording' && (
        <div className="card" style={{ marginBottom: 16, maxWidth: 400 }}>
          <p className="info" style={{ marginBottom: 12 }}>
            Recording… {recorder.pointCount} points captured.
          </p>
          <button type="button" className="btn btn-sm" onClick={handleStopRecording}>
            Stop recording
          </button>
        </div>
      )}

      {awaitingLandmarks && (
        <form onSubmit={handleSaveLandmarkNames} className="card" style={{ marginBottom: 16, maxWidth: 400 }}>
          <p className="info" style={{ marginBottom: 12 }}>Name the start and destination of this walk.</p>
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
          <button type="submit" className="btn btn-sm" disabled={busy}>
            Save names
          </button>
        </form>
      )}

      {!awaitingLandmarks && recorder.status === 'idle' && (
        <div className="link-row" style={{ marginBottom: 16 }}>
          <button type="button" className="btn btn-sm" onClick={recorder.start}>
            Record a new route
          </button>
          <button type="button" className="btn-quiet" disabled={busy} onClick={handleSimulateRecording}>
            Simulate a recording (demo)
          </button>
        </div>
      )}

      {recordings.length > 0 && (
        <ul className="route-list" style={{ maxWidth: 400 }}>
          {recordings.map((recording) => (
            <li key={recording.id} className="card" style={{ borderStyle: 'dashed' }}>
              <div className="link-row" style={{ marginBottom: 8 }}>
                <span className="badge badge-warning">Pending</span>
                <span className="info" style={{ flex: 1 }}>
                  {recording.path?.coordinates.length ?? 0} points · {new Date(recording.created_at).toLocaleDateString()}
                </span>
              </div>

              {promotingId === recording.id ? (
                <form onSubmit={(e) => handlePromote(e, recording)} className="link-row">
                  <input
                    type="text"
                    value={promoteName}
                    onChange={(e) => setPromoteName(e.target.value)}
                    placeholder="Market walk"
                    required
                    style={{ background: 'var(--color-bg-light)', border: 'none', borderRadius: 8, padding: '10px 12px', fontSize: 15, flex: 1 }}
                  />
                  <button type="submit" className="btn btn-sm" disabled={busy}>
                    Save as route
                  </button>
                  <button type="button" className="btn-link" onClick={() => setPromotingId(null)}>
                    Cancel
                  </button>
                </form>
              ) : (
                <div className="link-row">
                  <button type="button" className="btn btn-sm" onClick={() => { setPromotingId(recording.id); setPromoteName(''); }}>
                    Promote to route
                  </button>
                  <button type="button" className="btn-link" onClick={() => handleDeleteRecording(recording.id)}>
                    Delete
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {routes.length === 0 && <p className="info">No routes yet — record a walk above, then promote it to a route to start adding stops.</p>}

      {routes.length > 0 && (
        <ul className="route-list" style={{ maxWidth: 400 }}>
          {routes.map((route) => (
            <li key={route.id}>
              <button
                type="button"
                className={`route-item${route.id === selectedRouteId ? ' active' : ''}`}
                onClick={() => handleSelectRoute(route)}
              >
                {route.name}
              </button>
            </li>
          ))}
        </ul>
      )}

      {selectedRoute && (
        <div className="grid-2col">
          {selectedRoute.path && selectedRoute.path.coordinates.length > 0 ? (
            <RecordingMapLabeler
              path={selectedRoute.path}
              notes={notes}
              pinnedLat={pinnedLat}
              pinnedLng={pinnedLng}
              onPick={(lat, lng) => {
                setPinnedLat(lat);
                setPinnedLng(lng);
              }}
            />
          ) : (
            <RouteMapCard stopCount={notes.length} />
          )}

          <div className="card">
            <h2 style={{ marginBottom: 16 }}>{selectedRoute.name}</h2>
            {selectedRoute.path && selectedRoute.path.coordinates.length > 0 ? (
              <form onSubmit={handleAddNote}>
                <p className="info" style={{ marginBottom: 12 }}>
                  {pinnedLat !== null && pinnedLng !== null
                    ? `📍 Pinned: ${pinnedLat.toFixed(5)}, ${pinnedLng.toFixed(5)}`
                    : "Click a point on the map to pin this stop's location — required."}
                </p>
                <label className="field">
                  <span>Landmark</span>
                  <input type="text" value={landmark} onChange={(e) => setLandmark(e.target.value)} placeholder="Playground on the right" required />
                </label>
                <label className="field">
                  <span>Instruction</span>
                  <input
                    type="text"
                    value={instruction}
                    onChange={(e) => setInstruction(e.target.value)}
                    placeholder="Turn left at the traffic light"
                    required
                  />
                </label>
                <label className="field">
                  <span>Applies near</span>
                  <input
                    type="text"
                    value={appliesNear}
                    onChange={(e) => setAppliesNear(e.target.value)}
                    placeholder="Chong Pang Market junction, Yishun Ave 5"
                    required
                  />
                </label>
                <button type="submit" className="btn" disabled={busy || !canSubmitNote}>
                  Save route note
                </button>
              </form>
            ) : (
              <p className="info">
                This route has no recorded path (created before map-pin labeling was required), so new stops can't be added — every
                stop now needs a real map pin. Record a new walk and promote it to a route instead.
              </p>
            )}

            {notes.length > 0 && (
              <ul className="step-list">
                {notes.map((note) => (
                  <li key={note.id}>
                    <span className="mono-label">Stop {note.step_order}</span>
                    <span style={{ fontWeight: 600 }}>{note.landmark}</span>
                    <span className="info">{note.instruction}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
