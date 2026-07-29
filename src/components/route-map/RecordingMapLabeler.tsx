import { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Polyline, Marker, AttributionControl, useMapEvents, useMap } from 'react-leaflet';
import L from 'leaflet';
import { lineString, point } from '@turf/helpers';
import nearestPointOnLine from '@turf/nearest-point-on-line';
import 'leaflet/dist/leaflet.css';
import { RouteArrowhead } from './RouteArrowhead';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

// L.Icon.Default.mergeOptions({iconUrl: ...}) does NOT reliably fix Vite's
// asset-path mismatch — Leaflet's Default icon still runs its own internal
// path auto-detection and concatenates that in front of the override,
// producing a mangled, doubled, 404ing URL. Building a plain L.Icon and
// passing it explicitly to every Marker sidesteps that auto-detection
// entirely — this is the actual fix, mergeOptions alone is not enough.
const defaultIcon = new L.Icon({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

// How far off the recorded path a click can land and still count as "on"
// it — snapped onto the nearest point of the path rather than placed
// exactly where clicked. Same tunable-later treatment as the other
// threshold placeholders in this codebase (50m drift, etc).
const SNAP_TOLERANCE_M = 50;

// A new stop must be at least this much further along the path than the
// previous one — not just "not behind it". Notes are shown to the senior in
// step_order as sequential navigation instructions between stops, so an
// out-of-order or practically-duplicate pin would produce a nonsensical
// walking sequence, not just a cosmetic map mistake.
const MIN_FORWARD_PROGRESS_M = 10;

type GeoJsonLineString = { type: 'LineString'; coordinates: [number, number][] };
type RouteNote = { id: string; landmark: string; applies_near_lat: number | null; applies_near_lng: number | null };

// GeoJSON is [lng, lat]; Leaflet is [lat, lng] — the exact swap flagged as a
// bug risk in GPS.md. Convert at this one boundary, nowhere else.
function toLatLng([lng, lat]: [number, number]): [number, number] {
  return [lat, lng];
}

function FitToPath({ path }: { path: GeoJsonLineString }) {
  const map = useMap();
  useEffect(() => {
    if (path.coordinates.length === 0) return;
    map.fitBounds(path.coordinates.map(toLatLng), { padding: [24, 24] });
  }, [map, path]);
  return null;
}

// A caregiver labeling a recorded route has no reason to pan/zoom away from
// it — the map only ever needs to show the immediate area around the walk.
// Capping the pannable area (and zoom range) means the browser can't
// request OneMap tiles for anywhere else at all, not just "usually won't."
function BoundTiles({ path }: { path: GeoJsonLineString }) {
  const map = useMap();
  useEffect(() => {
    if (path.coordinates.length === 0) return;
    const bounds = L.latLngBounds(path.coordinates.map(toLatLng)).pad(0.3);
    map.setMaxBounds(bounds);
  }, [map, path]);
  return null;
}

// Rejects/snaps a click against the recorded path itself, rather than
// accepting whatever point was clicked — otherwise a caregiver can place a
// note's location far from the actual walked route, which the drift
// detector will later measure against as if it were real ground truth.
// Also enforces forward-only progress along the path relative to the last
// already-placed stop (see MIN_FORWARD_PROGRESS_M above).
function ClickCapture({
  pathFeature,
  minAlongPath,
  onPick,
  onRejected,
}: {
  pathFeature: GeoJSON.Feature<GeoJSON.LineString>;
  minAlongPath: number | null;
  onPick: (lat: number, lng: number) => void;
  onRejected: (message: string) => void;
}) {
  useMapEvents({
    click(e) {
      const clicked = point([e.latlng.lng, e.latlng.lat]);
      const snapped = nearestPointOnLine(pathFeature, clicked, { units: 'meters' });
      const distanceMeters = snapped.properties.pointDistance ?? Infinity;
      if (distanceMeters > SNAP_TOLERANCE_M) {
        onRejected("That's too far from the recorded route — click closer to the line.");
        return;
      }

      const alongPath = snapped.properties.lineDistance ?? 0;
      if (minAlongPath !== null && alongPath < minAlongPath + MIN_FORWARD_PROGRESS_M) {
        onRejected('This spot is behind (or too close to) the previous stop — pins must move forward along the route.');
        return;
      }

      const [snappedLng, snappedLat] = snapped.geometry.coordinates;
      onPick(snappedLat, snappedLng);
    },
  });
  return null;
}

export function RecordingMapLabeler({
  path,
  notes,
  pinnedLat,
  pinnedLng,
  onPick,
}: {
  path: GeoJsonLineString;
  notes: RouteNote[];
  pinnedLat: number | null;
  pinnedLng: number | null;
  onPick: (lat: number, lng: number) => void;
}) {
  const [rejection, setRejection] = useState<string | null>(null);
  const center = path.coordinates.length > 0 ? toLatLng(path.coordinates[0]) : [1.3521, 103.8198];
  const pathFeature = useMemo(() => lineString(path.coordinates), [path]);
  const latLngPath = useMemo(() => path.coordinates.map(toLatLng), [path]);

  // The forward-progress check is relative to the most recently placed stop
  // that actually has coordinates — a note saved without pinning a location
  // (pins are optional) leaves no reference point, so skip back through
  // notes until a pinned one is found, if any.
  const minAlongPath = useMemo(() => {
    for (let i = notes.length - 1; i >= 0; i--) {
      const note = notes[i];
      if (note.applies_near_lat === null || note.applies_near_lng === null) continue;
      const snapped = nearestPointOnLine(pathFeature, point([note.applies_near_lng, note.applies_near_lat]), { units: 'meters' });
      return snapped.properties.lineDistance ?? 0;
    }
    return null;
  }, [notes, pathFeature]);

  function handlePick(lat: number, lng: number) {
    setRejection(null);
    onPick(lat, lng);
  }

  function handleRejected(message: string) {
    setRejection(message);
    window.setTimeout(() => setRejection(null), 3000);
  }

  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <MapContainer
        center={center as [number, number]}
        zoom={17}
        minZoom={15}
        maxZoom={19}
        style={{ height: 320, width: '100%' }}
        attributionControl={false}
      >
        <TileLayer
          url="https://www.onemap.gov.sg/maps/tiles/Default/{z}/{x}/{y}.png"
          attribution='<img src="https://www.onemap.gov.sg/web-assets/images/logo/om_logo.png" style="height:20px;width:20px"/>&nbsp;<a href="https://www.onemap.gov.sg/" target="_blank">OneMap</a>&nbsp;&copy;contributors&nbsp;&#124;&nbsp;<a href="https://www.sla.gov.sg/" target="_blank">Singapore Land Authority</a>'
        />
        {/* OneMap's own logo/link/SLA credit is contractually required (their
            Terms of Use); react-leaflet's default "Leaflet |" prefix in front
            of it is not — Leaflet's BSD license doesn't mandate attribution. */}
        <AttributionControl position="bottomright" prefix={false} />
        <FitToPath path={path} />
        <BoundTiles path={path} />
        <Polyline positions={latLngPath} pathOptions={{ color: '#1FBBB0', weight: 4 }} />
        <RouteArrowhead points={latLngPath} color="#1FBBB0" />
        {/* interactive={false} so these purely-informational pins can't
            swallow a click meant for the map underneath them — otherwise
            clicking near an existing stop to place the next one silently
            does nothing (the marker absorbs the click, ClickCapture never
            fires). Reproduced directly: clicking a pixel that happened to
            land on an existing marker never reached the map's click
            handler at all. */}
        {notes
          .filter((note) => note.applies_near_lat !== null && note.applies_near_lng !== null)
          .map((note) => (
            <Marker key={note.id} position={[note.applies_near_lat!, note.applies_near_lng!]} icon={defaultIcon} interactive={false} />
          ))}
        {pinnedLat !== null && pinnedLng !== null && (
          <Marker position={[pinnedLat, pinnedLng]} icon={defaultIcon} opacity={0.6} interactive={false} />
        )}
        <ClickCapture pathFeature={pathFeature} minAlongPath={minAlongPath} onPick={handlePick} onRejected={handleRejected} />
      </MapContainer>
      {rejection && (
        <p className="error" style={{ padding: '8px 12px', margin: 0 }}>
          {rejection}
        </p>
      )}
    </div>
  );
}
