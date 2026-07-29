import { useEffect, useRef } from 'react';
import nearestPointOnLine from '@turf/nearest-point-on-line';
import { lineString, point } from '@turf/helpers';
import { supabase } from '../lib/supabase';
import { haversineMeters } from '../lib/geo';

// See SHINE-tracker/GPS.md "Detection algorithm" for the spec this implements.
const BASE_THRESHOLD_M = 50;
const DEBOUNCE_MS = 15_000;

// Actual-path capture (SHINE-tracker/GPS.md) — same throttle/flush numbers
// as useRouteRecorder's pre-walk recording capture, reused here off this
// hook's already-running watchPosition tick rather than a second
// subscription.
const PATH_ACCURACY_LIMIT_M = 25;
const PATH_DISTANCE_THROTTLE_M = 5;
const PATH_FLUSH_INTERVAL_MS = 10_000;

// Auto-arrival at the current route note's pin — geofence-style: within
// radius+accuracy, sustained, auto-advances the step instead of requiring
// the senior to tap "I've arrived". Manual tap always stays available
// (this is additive, never the only way to advance) — see deliberation in
// chat history. Radius/sustain are demo-tuned, not from a real-device trial.
const ARRIVAL_RADIUS_M = 25;
const ARRIVAL_SUSTAIN_MS = 4_000;

export type RoutePath = { type: 'LineString'; coordinates: [number, number][] };
export type StopPoint = { lat: number; lng: number };

// Foreground-only by design (matches DECISIONS.md's accepted PWA-background
// limitation) — same shape as useRouteRecorder's watchPosition usage, just
// computing distance-to-path instead of appending points.
export function useDriftDetector({
  enabled,
  routePath,
  walkSessionId,
  onDrift,
  nextStopPoint,
  onArrive,
}: {
  enabled: boolean;
  routePath: RoutePath | null;
  walkSessionId: string | null;
  onDrift: (driftEventId: string) => void;
  // Current step's pin (null if the step has none, e.g. a legacy note with
  // no lat/lng — arrival check just no-ops, manual tap remains the only way
  // to advance for that step). Passed via ref below, not an effect
  // dependency — this changes every stop, far more often than routePath/
  // walkSessionId, and re-running the whole effect would restart
  // watchPosition and re-seed actual_path from the DB for no reason.
  nextStopPoint?: StopPoint | null;
  onArrive?: () => void;
}) {
  const watchIdRef = useRef<number | null>(null);
  const arrivalRef = useRef<{ point: StopPoint | null; onArrive: (() => void) | undefined; since: number | null }>({
    point: null,
    onArrive: undefined,
    since: null,
  });

  // Keeps arrivalRef current without touching the main effect below — resets
  // the sustain timer whenever the target itself changes (new stop, or the
  // same stop's point object changing identity), so leftover sustain time
  // from a previous stop never carries over.
  useEffect(() => {
    arrivalRef.current.point = nextStopPoint ?? null;
    arrivalRef.current.onArrive = onArrive;
    arrivalRef.current.since = null;
  }, [nextStopPoint, onArrive]);

  useEffect(() => {
    if (!enabled || !walkSessionId || !navigator.geolocation) return;

    // Drift math needs a real planned path; actual-path capture below does
    // not — a legacy no-path route (see GPS.md) still gets its walk traced,
    // it just never fires tier1 off it.
    const pathFeature = routePath && routePath.coordinates.length >= 2 ? lineString(routePath.coordinates) : null;
    let overThresholdSince: number | null = null;
    let fired = false;
    let cancelled = false;
    let flushTimer: number | null = null;
    // Seeded from the DB below (not started empty) so a mid-walk reload —
    // which re-mounts this effect — resumes the trace instead of losing
    // whatever was already flushed.
    let pathPoints: [number, number][] = [];

    function flushPath() {
      supabase
        .from('walk_sessions')
        .update({ actual_path: { type: 'LineString', coordinates: pathPoints } })
        .eq('id', walkSessionId as string)
        .then(() => {});
    }

    function handlePosition(pos: GeolocationPosition) {
      const { latitude, longitude, accuracy } = pos.coords;

      // Actual-path capture (SHINE-tracker/GPS.md) — runs regardless of
      // `fired`, since the senior is still walking (and still needs tracing)
      // after tier1 fires.
      if (accuracy <= PATH_ACCURACY_LIMIT_M) {
        const candidate: [number, number] = [longitude, latitude];
        const last = pathPoints[pathPoints.length - 1];
        if (!last || haversineMeters(last, candidate) >= PATH_DISTANCE_THROTTLE_M) {
          pathPoints = [...pathPoints, candidate];
        }
      }

      // Auto-arrival — independent of drift's `fired`/`pathFeature` gate,
      // since reaching the next stop has nothing to do with whether tier1
      // has already fired or whether this route even has a planned path.
      const target = arrivalRef.current;
      if (target.point) {
        const distanceToStop = haversineMeters([longitude, latitude], [target.point.lng, target.point.lat]);
        if (distanceToStop <= ARRIVAL_RADIUS_M + accuracy) {
          if (target.since === null) {
            target.since = Date.now();
          } else if (Date.now() - target.since >= ARRIVAL_SUSTAIN_MS) {
            const callback = target.onArrive;
            // Cleared immediately so a rapid next tick (before React
            // re-renders with the advanced step) can't fire this same
            // target twice.
            target.point = null;
            target.since = null;
            callback?.();
          }
        } else {
          target.since = null;
        }
      }

      if (fired || !pathFeature) return;
      const snapped = nearestPointOnLine(pathFeature, point([longitude, latitude]), { units: 'meters' });
      const distance = snapped.properties.dist ?? 0;

      if (distance <= BASE_THRESHOLD_M + accuracy) {
        overThresholdSince = null;
        return;
      }
      if (overThresholdSince === null) {
        overThresholdSince = Date.now();
        return;
      }
      const elapsedMs = Date.now() - overThresholdSince;
      if (elapsedMs < DEBOUNCE_MS) return;

      fired = true;
      supabase
        .from('drift_events')
        .insert({
          walk_session_id: walkSessionId,
          tier: 1,
          duration_off_route_seconds: Math.round(elapsedMs / 1000),
          detected_lat: latitude,
          detected_lng: longitude,
        })
        .select('id')
        .single()
        .then(({ data, error }) => {
          if (!error && data) onDrift(data.id);
        });
    }

    // Seed from whatever's already persisted, then start watching — guarded
    // by `cancelled` in case cleanup runs before this resolves.
    supabase
      .from('walk_sessions')
      .select('actual_path')
      .eq('id', walkSessionId)
      .single()
      .then(({ data }) => {
        if (cancelled) return;
        const existing = data?.actual_path as RoutePath | null;
        pathPoints = existing?.coordinates ?? [];
        watchIdRef.current = navigator.geolocation.watchPosition(handlePosition, () => {}, { enableHighAccuracy: true });
        flushTimer = window.setInterval(flushPath, PATH_FLUSH_INTERVAL_MS);
      });

    return () => {
      cancelled = true;
      if (flushTimer !== null) window.clearInterval(flushTimer);
      // Only flush if the seed fetch actually resolved before teardown —
      // otherwise pathPoints is still its initial empty array and this
      // would overwrite whatever was already persisted with nothing.
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
        flushPath();
      }
    };
    // routePath is fetched once per route and held in state without changing
    // identity mid-walk, so comparing by reference here is fine.
  }, [enabled, walkSessionId, routePath, onDrift]);
}
