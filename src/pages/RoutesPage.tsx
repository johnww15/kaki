import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { CaregiverLayout } from '../components/CaregiverLayout';
import { RouteMapCard } from '../components/RouteMapCard';

type Elder = { id: string; name: string };
type Route = { id: string; elder_id: string; name: string };
type RouteNote = { id: string; step_order: number; landmark: string; instruction: string; applies_near: string | null };

export function RoutesPage() {
  const [elders, setElders] = useState<Elder[]>([]);
  const [selectedElderId, setSelectedElderId] = useState<string | null>(null);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [showNewRouteForm, setShowNewRouteForm] = useState(false);
  const [newRouteName, setNewRouteName] = useState('');
  const [notes, setNotes] = useState<RouteNote[]>([]);

  const [landmark, setLandmark] = useState('');
  const [instruction, setInstruction] = useState('');
  const [appliesNear, setAppliesNear] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase
      .from('elders')
      .select('id, name')
      .order('created_at')
      .then(({ data, error }) => {
        if (error) setError(error.message);
        else {
          setElders(data ?? []);
          if (data && data.length > 0) setSelectedElderId((current) => current ?? data[0].id);
        }
      });
  }, []);

  useEffect(() => {
    if (!selectedElderId) return;
    setSelectedRouteId(null);
    setNotes([]);
    setShowNewRouteForm(false);
    loadRoutes(selectedElderId);
  }, [selectedElderId]);

  async function loadRoutes(elderId: string) {
    const { data, error } = await supabase
      .from('routes')
      .select('id, elder_id, name')
      .eq('elder_id', elderId)
      .order('created_at');
    if (error) {
      setError(error.message);
      return;
    }
    setRoutes(data ?? []);
  }

  async function loadNotes(routeId: string) {
    const { data, error } = await supabase
      .from('route_notes')
      .select('id, step_order, landmark, instruction, applies_near')
      .eq('route_id', routeId)
      .order('step_order');
    if (error) setError(error.message);
    else setNotes(data ?? []);
  }

  function handleSelectRoute(route: Route) {
    setSelectedRouteId(route.id);
    setShowNewRouteForm(false);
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
      .select('id, elder_id, name')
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
    });
    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }

    setLandmark('');
    setInstruction('');
    setAppliesNear('');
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

      {error && <p className="error">{error}</p>}

      {elders.length === 0 && <p className="info">No elders yet — add one from the Elders tab first.</p>}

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
          <RouteMapCard stopCount={notes.length} />

          <div className="card">
            <h2 style={{ marginBottom: 16 }}>{selectedRoute.name}</h2>
            <form onSubmit={handleAddNote}>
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
