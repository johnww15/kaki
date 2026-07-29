import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { haversineMeters } from '../lib/geo';

const RECORDING_KEY = 'kaki_active_recording';
const ACCURACY_LIMIT_M = 25;
const DISTANCE_THROTTLE_M = 5;
const FLUSH_INTERVAL_MS = 10_000;

export type LngLat = [number, number];
type ActiveRecording = { recordingId: string; seniorId: string; points: LngLat[] };

function getSavedRecording(): ActiveRecording | null {
  const raw = localStorage.getItem(RECORDING_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ActiveRecording;
  } catch {
    return null;
  }
}

export type RecorderStatus = 'idle' | 'pending-resume' | 'recording';

// Shared by both the caregiver (SeniorRoutesTab) and senior (SeniorView) capture UI
// — see SHINE-tracker/GPS.md for the full spec this implements.
//
// Simplification from the spec worth noting: GPS.md describes flushing via
// an atomic `jsonb_set(path, '{coordinates}', path->'coordinates' || batch)`
// append (needs a Postgres RPC function, since PostgREST can't express that
// as a plain column update). Since exactly one device ever writes to a given
// recording, sequentially, there's no concurrent-writer race to guard
// against here — so each flush just overwrites `path` with the *full*
// accumulated points array (already held client-side) instead. Same
// resilience properties (local buffer, periodic sync, survives a reload via
// localStorage), no new migration needed.
export function useRouteRecorder(seniorId: string | null) {
  const [status, setStatus] = useState<RecorderStatus>('idle');
  const [pointCount, setPointCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const recordingIdRef = useRef<string | null>(null);
  const pointsRef = useRef<LngLat[]>([]);
  const watchIdRef = useRef<number | null>(null);
  const flushTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const saved = getSavedRecording();
    if (saved && saved.seniorId === seniorId) {
      recordingIdRef.current = saved.recordingId;
      pointsRef.current = saved.points;
      setPointCount(saved.points.length);
      setStatus('pending-resume');
    }
  }, [seniorId]);

  function persistLocally() {
    if (!recordingIdRef.current || !seniorId) return;
    const record: ActiveRecording = { recordingId: recordingIdRef.current, seniorId, points: pointsRef.current };
    localStorage.setItem(RECORDING_KEY, JSON.stringify(record));
  }

  async function flush() {
    if (!recordingIdRef.current) return;
    const { error } = await supabase
      .from('route_recordings')
      .update({ path: { type: 'LineString', coordinates: pointsRef.current } })
      .eq('id', recordingIdRef.current);
    if (error) setError(error.message);
  }

  function handlePosition(pos: GeolocationPosition) {
    const { latitude, longitude, accuracy } = pos.coords;
    if (accuracy > ACCURACY_LIMIT_M) return;

    const candidate: LngLat = [longitude, latitude];
    const last = pointsRef.current[pointsRef.current.length - 1];
    if (last && haversineMeters(last, candidate) < DISTANCE_THROTTLE_M) return;

    pointsRef.current = [...pointsRef.current, candidate];
    setPointCount(pointsRef.current.length);
    persistLocally();
  }

  function beginWatch() {
    if (!navigator.geolocation) {
      setError('Location is not available on this device.');
      return;
    }
    watchIdRef.current = navigator.geolocation.watchPosition(
      handlePosition,
      () => setError('Location access is needed to record a walk — check your device settings.'),
      { enableHighAccuracy: true }
    );
    flushTimerRef.current = window.setInterval(flush, FLUSH_INTERVAL_MS);
    setStatus('recording');
  }

  async function start() {
    if (!seniorId) return;
    setError(null);
    const { data, error } = await supabase.from('route_recordings').insert({ senior_id: seniorId }).select('id').single();
    if (error || !data) {
      setError(error?.message ?? 'Could not start recording');
      return;
    }
    recordingIdRef.current = data.id;
    pointsRef.current = [];
    setPointCount(0);
    persistLocally();
    beginWatch();
  }

  function resume() {
    if (!recordingIdRef.current) return;
    setError(null);
    beginWatch();
  }

  // Async and awaited by callers (not fire-and-forget) — a caller that
  // wants to refresh its own list of recordings right after discarding
  // needs the delete to have actually landed first, or the refetch can
  // still include the just-discarded row.
  async function discard() {
    const id = recordingIdRef.current;
    recordingIdRef.current = null;
    pointsRef.current = [];
    setPointCount(0);
    localStorage.removeItem(RECORDING_KEY);
    setStatus('idle');
    if (id) await supabase.from('route_recordings').delete().eq('id', id);
  }

  async function stop() {
    if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
    if (flushTimerRef.current !== null) window.clearInterval(flushTimerRef.current);
    watchIdRef.current = null;
    flushTimerRef.current = null;

    await flush();
    localStorage.removeItem(RECORDING_KEY);
    const finishedId = recordingIdRef.current;
    const finishedPoints = pointsRef.current;
    // Endpoints returned here (not re-read from the row later) since the
    // caller's next step is naming them as landmarks — cheaper than a
    // roundtrip, and pointsRef is about to be cleared below.
    const startPoint = finishedPoints[0] ?? null;
    const endPoint = finishedPoints[finishedPoints.length - 1] ?? null;
    recordingIdRef.current = null;
    pointsRef.current = [];
    setStatus('idle');
    return { recordingId: finishedId, pointCount: finishedPoints.length, startPoint, endPoint };
  }

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
      if (flushTimerRef.current !== null) window.clearInterval(flushTimerRef.current);
    };
  }, []);

  return { status, pointCount, error, start, resume, discard, stop };
}
