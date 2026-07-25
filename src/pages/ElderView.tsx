import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { getPairedElderId } from '../lib/elder';
import { CheckInScreen } from '../components/CheckInScreen';

type RouteNote = { id: string; step_order: number; landmark: string; instruction: string };

function arrowFor(instruction: string) {
  const lower = instruction.toLowerCase();
  if (lower.includes('left')) return '←';
  if (lower.includes('right')) return '→';
  return '↑';
}

export function ElderView() {
  const elderId = getPairedElderId();
  const [name, setName] = useState<string | null>(null);
  const [routeId, setRouteId] = useState<string | null>(null);
  const [routeName, setRouteName] = useState<string | null>(null);
  const [notes, setNotes] = useState<RouteNote[] | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [driftEventId, setDriftEventId] = useState<string | null>(null);

  useEffect(() => {
    if (!elderId) return;

    supabase
      .from('elders')
      .select('name')
      .eq('id', elderId)
      .single()
      .then(({ data }) => setName(data?.name ?? null));

    supabase
      .from('routes')
      .select('id, name')
      .eq('elder_id', elderId)
      .maybeSingle()
      .then(({ data: route }) => {
        if (!route) {
          setNotes([]);
          return;
        }
        setRouteId(route.id);
        setRouteName(route.name);
        supabase
          .from('route_notes')
          .select('id, step_order, landmark, instruction')
          .eq('route_id', route.id)
          .order('step_order')
          .then(({ data }) => setNotes(data ?? []));
      });
  }, [elderId]);

  // Manual demo trigger for Tier 1 stands in for GPS-based drift detection.
  // Writes a real drift_event (tier 1) so the check-in responses below have
  // something real to update — this is a genuine, if manually-triggered,
  // slice of the DriftEvent lifecycle from README's state model, not mocked.
  async function handleSimulateDrift() {
    if (!elderId || !routeId) return;
    const { data: session, error: sessionError } = await supabase
      .from('walk_sessions')
      .insert({ elder_id: elderId, route_id: routeId })
      .select('id')
      .single();
    if (sessionError || !session) return;

    const { data: event, error: eventError } = await supabase
      .from('drift_events')
      .insert({ walk_session_id: session.id, tier: 1, duration_off_route_seconds: 60 })
      .select('id')
      .single();
    if (eventError || !event) return;

    setDriftEventId(event.id);
    setCheckInOpen(true);
  }

  async function handleFine() {
    if (driftEventId) {
      await supabase
        .from('drift_events')
        .update({ tier1_responded_at: new Date().toISOString(), tier1_response: 'ok', resolved_at: new Date().toISOString() })
        .eq('id', driftEventId);
    }
    setDriftEventId(null);
    setCheckInOpen(false);
  }

  async function handleNeedHelp() {
    if (driftEventId) {
      await supabase
        .from('drift_events')
        .update({
          tier1_responded_at: new Date().toISOString(),
          tier1_response: 'help',
          tier: 2,
          tier2_notified_at: new Date().toISOString(),
        })
        .eq('id', driftEventId);
    }
    // Per README, the elder's phone shows nothing further either way once
    // Tier 2 fires — the fail-safe timer + pending-alarm circle ticket
    // (TICKETS.md) will sit between this tap and the write above.
    setDriftEventId(null);
    setCheckInOpen(false);
  }

  if (!elderId) {
    return (
      <section id="elder" className="page elder-scale">
        <h1>Kaki</h1>
        <p>This device isn't paired yet — ask your caregiver for a pairing link.</p>
      </section>
    );
  }

  if (notes === null) {
    return (
      <section id="elder" className="page elder-scale">
        <h1>Kaki</h1>
        <p>Loading…</p>
      </section>
    );
  }

  if (notes.length === 0) {
    return (
      <section id="elder" className="page elder-scale">
        <h1>Kaki</h1>
        <p>Hi{name ? `, ${name}` : ''}. No route set up yet — ask your caregiver to add one.</p>
      </section>
    );
  }

  if (stepIndex >= notes.length) {
    return (
      <section id="elder" className="phone-screen elder-scale">
        <div />
        <div className="walk-middle">
          <p className="walk-instruction">You've arrived!</p>
          <p className="walk-landmark">Nice walk, {name ?? 'there'}.</p>
        </div>
        <div />
      </section>
    );
  }

  if (checkInOpen) {
    return <CheckInScreen onFine={handleFine} onNeedHelp={handleNeedHelp} />;
  }

  const current = notes[stepIndex];

  return (
    <section id="elder" className="phone-screen">
      <div className="walk-top">
        <span className="walk-progress-label">
          Stop {stepIndex + 1} of {notes.length}
        </span>
        {routeName && <span className="walk-route-name">{routeName}</span>}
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
        {/* Manual advance/drift-trigger stand in for GPS until the
            mockGpsFeed/real-GPS/drift-detection tickets wire this for real. */}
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
  );
}
