import { useEffect, useRef } from 'react';
import nearestPointOnLine from '@turf/nearest-point-on-line';
import { lineString, point } from '@turf/helpers';
import { supabase } from './supabase';

// See SHINE-tracker/GPS.md "Detection algorithm" for the spec this implements.
const BASE_THRESHOLD_M = 50;
const DEBOUNCE_MS = 15_000;

export type RoutePath = { type: 'LineString'; coordinates: [number, number][] };

// Foreground-only by design (matches DECISIONS.md's accepted PWA-background
// limitation) — same shape as useRouteRecorder's watchPosition usage, just
// computing distance-to-path instead of appending points.
export function useDriftDetector({
  enabled,
  routePath,
  walkSessionId,
  onDrift,
}: {
  enabled: boolean;
  routePath: RoutePath | null;
  walkSessionId: string | null;
  onDrift: (driftEventId: string) => void;
}) {
  const watchIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled || !walkSessionId || !routePath || routePath.coordinates.length < 2 || !navigator.geolocation) return;

    const pathFeature = lineString(routePath.coordinates);
    let overThresholdSince: number | null = null;
    let fired = false;

    function handlePosition(pos: GeolocationPosition) {
      if (fired) return;
      const { latitude, longitude, accuracy } = pos.coords;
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

    watchIdRef.current = navigator.geolocation.watchPosition(handlePosition, () => {}, { enableHighAccuracy: true });

    return () => {
      if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    };
    // routePath is fetched once per route and held in state without changing
    // identity mid-walk, so comparing by reference here is fine.
  }, [enabled, walkSessionId, routePath, onDrift]);
}
