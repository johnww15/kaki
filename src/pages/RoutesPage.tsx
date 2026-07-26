import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useElders } from '../lib/ElderContext';
import { useRouteRecorder } from '../lib/useRouteRecorder';
import { CaregiverLayout } from '../components/CaregiverLayout';
import { RouteMapCard } from '../components/RouteMapCard';
import { RecordingMapLabeler } from '../components/RecordingMapLabeler';

type GeoJsonLineString = { type: 'LineString'; coordinates: [number, number][] };
type Route = { id: string; elder_id: string; name: string; path: GeoJsonLineString | null };
type RouteNote = {
  id: string;
  step_order: number;
  landmark: string;
  instruction: string;
  applies_near: string | null;
  applies_near_lat: number | null;
  applies_near_lng: number | null;
};
type RouteRecording = { id: string; elder_id: string; path: GeoJsonLineString | null; created_at: string };

export function RoutesPage() {
  const { elders, error: eldersError } = useElders();
  const [selectedElderId, setSelectedElderId] = useState<string | null>(null);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [recordings, setRecordings] = useState<RouteRecording[]>([]);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [showNewRouteForm, setShowNewRouteForm] = useState(false);
  const [newRouteName, setNewRouteName] = useState('');
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [promoteName, setPromoteName] = useState('');
  const [notes, setNotes] = useState<RouteNote[]>([]);

  const [landmark, setLandmark] = useState('');
  const [instruction, setInstruction] = useState('');
  const [appliesNear, setAppliesNear] = useState('');
  const [pinnedLat, setPinnedLat] = useState<number | null>(null);
  const [pinnedLng, setPinnedLng] = useState<number | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const recorder = useRouteRecorder(selectedElderId);

  useEffect(() => {
    if (elders.length > 0) setSelectedElderId((current) => current ?? elders[0].id);
  }, [elders]);

  useEffect(() => {
    if (!selectedElderId) return;
    setSelectedRouteId(null);
    setNotes([]);
    setShowNewRouteForm(false);
    setPromotingId(null);
    loadRoutes(selectedElderId);
    loadRecordings(selectedElderId);

    // Without this, a recording made on the elder's own device (or by the
    // caregiver in another tab) never shows up here until something else
    // happens to force a refetch — same gap AlertsPage already closed for
    // drift_events. Scoped to this elder via `filter`, unlike AlertsPage's
    // unfiltered subscription, since this page is already elder-scoped.
    const channel = supabase
      .channel(`route_recordings_${selectedElderId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'route_recordings', filter: `elder_id=eq.${selectedElderId}` },
        () => loadRecordings(selectedElderId)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedElderId]);

  async function loadRoutes(elderId: string) {
    const { data, error } = await supabase
      .from('routes')
      .select('id, elder_id, name, path')
      .eq('elder_id', elderId)
      .order('created_at');
    if (error) {
      setError(error.message);
      return;
    }
    setRoutes(data ?? []);
  }

  async function loadRecordings(elderId: string) {
    const { data, error } = await supabase
      .from('route_recordings')
      .select('id, elder_id, path, created_at')
      .eq('elder_id', elderId)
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
    setShowNewRouteForm(false);
    setPinnedLat(null);
    setPinnedLng(null);
    loadNotes(route.id);
  }

  async function handleCreateRoute(e: FormEvent) {
    e.preventDefault();
    if (!selectedElderId) return;
    setError(null);
    setBusy(true);

    const { data, error } = await supabase
      .from('routes')
      .insert({ elder_id: selectedElderId, name: newRouteName })
      .select('id, elder_id, name, path')
      .single();
    if (error || !data) {
      setError(error?.message ?? 'Could not create route');
      setBusy(false);
      return;
    }

    setRoutes((prev) => [...prev, data]);
    setSelectedRouteId(data.id);
    setNotes([]);
    setNewRouteName('');
    setShowNewRouteForm(false);
    setBusy(false);
  }

  // Demo-only stand-in for the not-yet-built live recording capture UI
  // (start/stop + watchPosition, see GPS.md) — same "manual trigger against
  // real data" pattern as AlertsPage's "Send test alert (demo)" button.
  // Inserts a real route_recordings row with a plausible short path so the
  // promote/label flow can be exercised without needing the SQL editor.
  async function handleSimulateRecording() {
    if (!selectedElderId) return;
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

    const { error } = await supabase.from('route_recordings').insert({ elder_id: selectedElderId, path });
    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }

    await loadRecordings(selectedElderId);
    setBusy(false);
  }

  async function handleStopRecording() {
    await recorder.stop();
    if (selectedElderId) await loadRecordings(selectedElderId);
  }

  // Same reasoning as handleStopRecording above: discard() deletes the
  // underlying row but has no way to know about (or update) this page's own
  // `recordings` list — without this, a discarded recording that had
  // already been fetched into the pending list (e.g. after a reload) stays
  // behind as a stale, already-deleted phantom card.
  async function handleDiscardRecording() {
    await recorder.discard();
    if (selectedElderId) await loadRecordings(selectedElderId);
  }

  // Turns a pending GPS recording into a real, usable route — copies the
  // recorded path across, then drops straight into the existing note editor
  // so the caregiver can label it. The recording itself isn't deleted here;
  // that's a separate, caregiver-initiated action (see handleDeleteRecording)
  // per GPS.md — "left for the caregiver to delete manually," not automatic.
  async function handlePromote(e: FormEvent, recording: RouteRecording) {
    e.preventDefault();
    if (!selectedElderId) return;
    setError(null);
    setBusy(true);

    const { data, error } = await supabase
      .from('routes')
      .insert({ elder_id: selectedElderId, name: promoteName, path: recording.path })
      .select('id, elder_id, name, path')
      .single();
    if (error || !data) {
      setError(error?.message ?? 'Could not create route from this recording');
      setBusy(false);
      return;
    }

    setRoutes((prev) => [...prev, data]);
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

  async function handleAddNote(e: FormEvent) {
    e.preventDefault();
    if (!selectedRouteId) return;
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

  const selectedElder = elders.find((e) => e.id === selectedElderId);
  const selectedRoute = routes.find((r) => r.id === selectedRouteId);

  return (
    <CaregiverLayout active="routes">
      <div className="page-header">
        <h1>Route notes</h1>
        <p>{selectedElder ? `Recording routes for ${selectedElder.name}` : 'Pick an elder to record a route for.'}</p>
      </div>

      {elders.length > 1 && (
        <label className="field" style={{ maxWidth: 320 }}>
          <span>Elder</span>
          <select
            value={selectedElderId ?? ''}
            onChange={(e) => setSelectedElderId(e.target.value)}
            disabled={recorder.status === 'recording'}
            style={{ background: 'var(--color-bg-light)', border: 'none', borderRadius: 8, padding: '10px 12px', fontSize: 15 }}
          >
            {elders.map((elder) => (
              <option key={elder.id} value={elder.id}>
                {elder.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {(error || eldersError || recorder.error) && <p className="error">{error ?? eldersError ?? recorder.error}</p>}

      {elders.length === 0 && <p className="info">No elders yet — add one from the Elders tab first.</p>}

      {selectedElderId && recorder.status === 'pending-resume' && (
        <div className="card" style={{ marginTop: 16, maxWidth: 400 }}>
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

      {selectedElderId && recorder.status === 'recording' && (
        <div className="card" style={{ marginTop: 16, maxWidth: 400 }}>
          <p className="info" style={{ marginBottom: 12 }}>
            Recording… {recorder.pointCount} points captured.
          </p>
          <button type="button" className="btn btn-sm" onClick={handleStopRecording}>
            Stop recording
          </button>
        </div>
      )}

      {selectedElderId && recorder.status === 'idle' && (
        <div className="link-row" style={{ marginTop: 16 }}>
          <button type="button" className="btn btn-sm" onClick={recorder.start}>
            Record a new route
          </button>
          <button type="button" className="btn-quiet" disabled={busy} onClick={handleSimulateRecording}>
            Simulate a recording (demo)
          </button>
        </div>
      )}

      {selectedElderId && recordings.length > 0 && (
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

      {selectedElderId && (
        <>
          {routes.length === 0 && !showNewRouteForm && <p className="info">This elder has no routes yet — add one to start recording stops.</p>}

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

          {!showNewRouteForm && (
            <button type="button" className="btn-link" style={{ marginTop: 12 }} onClick={() => setShowNewRouteForm(true)}>
              + Add route
            </button>
          )}

          {showNewRouteForm && (
            <form onSubmit={handleCreateRoute} className="card stack" style={{ marginTop: 16, maxWidth: 400 }}>
              <label className="field">
                <span>Route name</span>
                <input type="text" value={newRouteName} onChange={(e) => setNewRouteName(e.target.value)} placeholder="Market walk" required />
              </label>
              <div className="link-row">
                <button type="submit" className="btn" disabled={busy}>
                  Create route
                </button>
                <button type="button" className="btn-link" onClick={() => setShowNewRouteForm(false)}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </>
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
            <form onSubmit={handleAddNote}>
              {selectedRoute.path && (
                <p className="info" style={{ marginBottom: 12 }}>
                  {pinnedLat !== null && pinnedLng !== null
                    ? `📍 Pinned: ${pinnedLat.toFixed(5)}, ${pinnedLng.toFixed(5)}`
                    : 'Click a point on the map to pin this stop\'s location (optional).'}
                </p>
              )}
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
                />
              </label>
              <button type="submit" className="btn" disabled={busy}>
                Save route note
              </button>
            </form>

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
    </CaregiverLayout>
  );
}
