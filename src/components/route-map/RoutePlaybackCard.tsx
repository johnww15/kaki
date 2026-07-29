import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Polyline, AttributionControl, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { RouteArrowhead } from './RouteArrowhead';

type GeoJsonLineString = { type: 'LineString'; coordinates: [number, number][] };

// GeoJSON is [lng, lat]; Leaflet is [lat, lng] — same boundary conversion as
// RecordingMapLabeler/DeviationMapCard.
function toLatLng([lng, lat]: [number, number]): [number, number] {
  return [lat, lng];
}

const PLAYBACK_STEP_MS = 80;

// Fits to whichever set of points is currently focused — both by default,
// just the actual (orange) trace after "Replay", just the planned (teal)
// route after "Route". Deliberately keyed off the full point set, not the
// progressively-drawn replay slice, so the view doesn't keep re-fitting on
// every animation frame.
function FitToScene({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    map.fitBounds(L.latLngBounds(points), { padding: [24, 24] });
  }, [map, points]);
  return null;
}

// Caregiver diary detail — replays the senior's actual GPS trace
// (walk_sessions.actual_path) alongside the planned route, if any. Simple
// progressive draw at a fixed speed, not a time-accurate scrubber — see
// SHINE-tracker/GPS.md.
export function RoutePlaybackCard({ routePath, actualPath }: { routePath: GeoJsonLineString | null; actualPath: GeoJsonLineString | null }) {
  const actualLatLng = useMemo(() => actualPath?.coordinates.map(toLatLng) ?? [], [actualPath]);
  const plannedLatLng = useMemo(() => routePath?.coordinates.map(toLatLng) ?? [], [routePath]);

  const [drawnCount, setDrawnCount] = useState(actualLatLng.length);
  const [focus, setFocus] = useState<'both' | 'actual' | 'planned'>('both');
  const timerRef = useRef<number | null>(null);

  // Memoized so its identity is stable across renders that don't actually
  // change the focus/source points — otherwise FitToScene's effect (keyed on
  // this array) would re-fit the map on every 80ms replay animation tick.
  const focusedPoints = useMemo(() => {
    if (focus === 'planned') return plannedLatLng;
    if (focus === 'actual') return actualLatLng;
    return [...plannedLatLng, ...actualLatLng];
  }, [focus, plannedLatLng, actualLatLng]);

  useEffect(() => {
    // Start fully drawn (whole trace visible) — "Replay" re-runs the
    // progressive animation on demand rather than auto-playing on mount.
    setDrawnCount(actualLatLng.length);
  }, [actualLatLng]);

  function handleReplay() {
    setFocus('actual');
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    setDrawnCount(0);
    timerRef.current = window.setInterval(() => {
      setDrawnCount((count) => {
        const next = count + 1;
        if (next >= actualLatLng.length && timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        return next;
      });
    }, PLAYBACK_STEP_MS);
  }

  function handleShowRoute() {
    setFocus('planned');
  }

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, []);

  if (actualLatLng.length === 0) {
    return <p className="info">No GPS trace was captured for this walk.</p>;
  }

  const center = actualLatLng[0];
  const drawnActual = actualLatLng.slice(0, Math.max(1, drawnCount));

  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <MapContainer center={center} zoom={17} minZoom={14} maxZoom={19} style={{ height: 260, width: '100%' }} attributionControl={false}>
        <TileLayer
          url="https://www.onemap.gov.sg/maps/tiles/Default/{z}/{x}/{y}.png"
          attribution='<img src="https://www.onemap.gov.sg/web-assets/images/logo/om_logo.png" style="height:20px;width:20px"/>&nbsp;<a href="https://www.onemap.gov.sg/" target="_blank">OneMap</a>&nbsp;&copy;contributors&nbsp;&#124;&nbsp;<a href="https://www.sla.gov.sg/" target="_blank">Singapore Land Authority</a>'
        />
        <AttributionControl position="bottomright" prefix={false} />

        <FitToScene points={focusedPoints} />
        {plannedLatLng.length > 0 && (
          <>
            <Polyline positions={plannedLatLng} pathOptions={{ color: '#1FBBB0', weight: 4, dashArray: '8 6' }} />
            <RouteArrowhead points={plannedLatLng} color="#1FBBB0" />
          </>
        )}
        <Polyline positions={drawnActual} pathOptions={{ color: '#F5A623', weight: 4 }} />
      </MapContainer>
      <div className="link-row" style={{ padding: '8px 12px' }}>
        <span className="info" style={{ flex: 1 }}>
          Actual route walked (orange){plannedLatLng.length > 0 ? ', planned route (teal, dashed)' : ''}.
        </span>
        <button type="button" className="btn-link" onClick={handleReplay}>
          Replay
        </button>
        {plannedLatLng.length > 0 && (
          <button type="button" className="btn-link" onClick={handleShowRoute}>
            Route
          </button>
        )}
      </div>
    </div>
  );
}
