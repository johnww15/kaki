import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { CaregiverLayout } from '../components/CaregiverLayout';
import { DeviationMapCard } from '../components/route-map/DeviationMapCard';
import { escalateStaleDriftEvents } from '../lib/driftEscalation';

const ESCALATION_POLL_MS = 8_000;

type GeoJsonLineString = { type: 'LineString'; coordinates: [number, number][] };
type Alert = {
  id: string;
  detected_at: string;
  duration_off_route_seconds: number | null;
  detected_lat: number | null;
  detected_lng: number | null;
  tier2_notified_at: string | null;
  tier1_response: 'ok' | 'help' | 'safe_nav' | null;
  safe_locations: { name: string } | null;
  walk_sessions: {
    seniors: { id: string; name: string; phone: string | null } | null;
    routes: { path: GeoJsonLineString | null } | null;
    actual_path: GeoJsonLineString | null;
  } | null;
};

// Scales the relative counter as an alert sits pending — minutes while
// fresh, then hours, then days, so a card that's been open for a while
// doesn't keep reading "312 MIN AGO".
function timeAgo(iso: string, now: number) {
  const minutes = Math.max(1, Math.round((now - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return `${minutes} MIN AGO`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} HR AGO`;
  const days = Math.round(hours / 24);
  return `${days} DAY${days === 1 ? '' : 'S'} AGO`;
}

function sentAtLabel(iso: string) {
  return new Date(iso).toLocaleString('en-SG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function AlertsPage() {
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Keeps the "X ago" counter progressing (e.g. MIN -> HR -> DAYS) while a
  // card sits open and pending, without needing any actual data change.
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    loadAlerts();

    // Realtime alert push: a drift_event created/updated anywhere (e.g. the
    // senior's own device escalating) should show up here without a manual
    // refresh. Re-fetching on any change is simpler and safer than patching
    // the single changed row client-side — payloads don't include the joined
    // senior/walk_session data this screen needs anyway.
    const channel = supabase
      .channel('drift_events_alerts')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'drift_events' }, () => {
        loadAlerts();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // Fail-safe path: catches a stale tier-1 drift_event even if the senior's
  // own device is closed/backgrounded and never runs its matching poll in
  // SeniorView — the caregiver dashboard is the side that actually needs the
  // tier-2 signal, so it shouldn't depend on the senior's tab being alive.
  // The realtime subscription above picks up the resulting tier flip
  // instantly; this loop doesn't need to touch `alerts` itself.
  useEffect(() => {
    const interval = window.setInterval(escalateStaleDriftEvents, ESCALATION_POLL_MS);
    return () => window.clearInterval(interval);
  }, []);

  async function loadAlerts() {
    const { data, error } = await supabase
      .from('drift_events')
      .select(
        'id, detected_at, duration_off_route_seconds, detected_lat, detected_lng, tier2_notified_at, tier1_response, safe_locations(name), walk_sessions(seniors(id, name, phone), routes(path), actual_path)'
      )
      .eq('tier', 2)
      .is('resolved_at', null)
      .order('detected_at', { ascending: false });
    if (error) setError(error.message);
    else setAlerts((data as unknown as Alert[]) ?? []);
  }

  async function handleResolve(alertId: string) {
    setBusy(true);
    const { error } = await supabase.from('drift_events').update({ resolved_at: new Date().toISOString() }).eq('id', alertId);
    if (error) setError(error.message);
    else await loadAlerts();
    setBusy(false);
  }

  // Demo-only: nothing writes a real tier-2 drift_event yet outside the
  // SeniorView "I need help" path, which needs a senior actually paired and
  // walking. This lets the alert screen itself be exercised/reviewed without
  // that whole chain — remove once real escalation triggers are routine.
  async function handleSendTestAlert() {
    setBusy(true);
    setError(null);

    const { data: senior, error: seniorError } = await supabase.from('seniors').select('id').limit(1).maybeSingle();
    if (seniorError || !senior) {
      setError(seniorError?.message ?? 'No senior to attach a test alert to — add one from the Seniors tab first.');
      setBusy(false);
      return;
    }

    const { data: route, error: routeError } = await supabase.from('routes').select('id').eq('senior_id', senior.id).maybeSingle();
    if (routeError || !route) {
      setError(routeError?.message ?? 'That senior has no route yet — add one from the Routes tab first.');
      setBusy(false);
      return;
    }

    const { data: session, error: sessionError } = await supabase
      .from('walk_sessions')
      .insert({ senior_id: senior.id, route_id: route.id })
      .select('id')
      .single();
    if (sessionError || !session) {
      setError(sessionError?.message ?? 'Could not create test walk session');
      setBusy(false);
      return;
    }

    const { error: eventError } = await supabase.from('drift_events').insert({
      walk_session_id: session.id,
      detected_at: new Date(Date.now() - 6 * 60_000).toISOString(),
      duration_off_route_seconds: 14 * 60,
      tier: 2,
      tier1_response: 'help',
      tier1_responded_at: new Date(Date.now() - 6 * 60_000).toISOString(),
      tier2_notified_at: new Date().toISOString(),
    });
    if (eventError) setError(eventError.message);
    else await loadAlerts();
    setBusy(false);
  }

  return (
    <CaregiverLayout active="alerts">
      <div className="page-header">
        <h1>Alerts</h1>
        <p>Tier 2 check-ins that need your attention.</p>
      </div>

      {error && <p className="error">{error}</p>}

      {alerts !== null && alerts.length === 0 && (
        <p className="info" style={{ marginTop: 16 }}>
          No active alerts.
        </p>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 20, marginTop: 16 }}>
        {(alerts ?? []).map((alert) => {
          const senior = alert.walk_sessions?.seniors;
          const minutesOff = alert.duration_off_route_seconds ? Math.round(alert.duration_off_route_seconds / 60) : null;
          // Same tier-2 surface, deliberately calmer framing — the senior
          // took action themselves (asked for directions), this isn't an
          // unresponsive-drift situation. See SeniorView's handleTakeSafe.
          const isSafeNav = alert.tier1_response === 'safe_nav';
          return (
            <div key={alert.id} className="card" style={{ maxWidth: 640 }}>
              <div className="alert-header">
                <span className={`badge ${isSafeNav ? 'badge-info' : 'badge-warning'}`}>
                  {isSafeNav ? 'Self-navigated' : 'Needs check'}
                </span>
                <div>
                  <span className="alert-timestamp">{timeAgo(alert.tier2_notified_at ?? alert.detected_at, now)}</span>
                  <span className="alert-sent-at">{sentAtLabel(alert.tier2_notified_at ?? alert.detected_at)}</span>
                </div>
              </div>
              <p className="alert-name">{senior?.name ?? 'Unknown senior'}</p>
              {senior?.phone && <p className="alert-phone">{senior.phone}</p>}
              {isSafeNav ? (
                <p className="alert-desc">
                  Asked for directions to {alert.safe_locations?.name ?? 'a saved safe location'}. No immediate action needed —
                  review when you can.
                </p>
              ) : (
                <p className="alert-desc">
                  Off {senior?.name ? 'their' : 'the'} usual route{minutesOff ? ` for ${minutesOff} min` : ''}. No response to the
                  check-in.
                </p>
              )}

              <DeviationMapCard
                path={alert.walk_sessions?.routes?.path ?? null}
                actualPath={alert.walk_sessions?.actual_path ?? null}
                driftLat={alert.detected_lat}
                driftLng={alert.detected_lng}
              />

              <div className="alert-actions">
                {senior?.phone ? (
                  <a className="btn-alert-call" href={`tel:${senior.phone}`}>
                    Call {senior.name}
                  </a>
                ) : (
                  <span className="btn-alert-call" aria-disabled="true" title="No phone number on file for this senior">
                    Call {senior?.name ?? 'senior'}
                  </span>
                )}
                <button type="button" className="btn-alert-resolve" disabled={busy} onClick={() => handleResolve(alert.id)}>
                  Mark as resolved
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <button type="button" className="btn-quiet" style={{ marginTop: 24 }} disabled={busy} onClick={handleSendTestAlert}>
        Send test alert (demo)
      </button>
    </CaregiverLayout>
  );
}
