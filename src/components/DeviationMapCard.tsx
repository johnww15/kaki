import { useEffect } from 'react';
import { MapContainer, TileLayer, Polyline, CircleMarker, AttributionControl, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { RouteArrowhead } from './RouteArrowhead';

type GeoJsonLineString = { type: 'LineString'; coordinates: [number, number][] };

// GeoJSON is [lng, lat]; Leaflet is [lat, lng] — same boundary conversion as
// RecordingMapLabeler.
function toLatLng([lng, lat]: [number, number]): [number, number] {
  return [lat, lng];
}

function FitToScene({ path, driftPoint }: { path: GeoJsonLineString; driftPoint: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    const points = path.coordinates.map(toLatLng);
    if (driftPoint) points.push(driftPoint);
    if (points.length === 0) return;
    map.fitBounds(L.latLngBounds(points), { padding: [24, 24] });
  }, [map, path, driftPoint]);
  return null;
}

// Real map for the caregiver's tier-2 alert — the planned route (path) plus,
// when the drift was detected by real GPS (not "Simulate drift"/the demo test
// alert, both of which have no real reading), the elder's actual last-known
// position. Falls back to the abstract SVG diagram when there's no path to
// draw at all — same "no real map tiles" case as RouteMapCard's legacy
// no-path routes.
export function DeviationMapCard({
  path,
  driftLat,
  driftLng,
}: {
  path: GeoJsonLineString | null;
  driftLat: number | null;
  driftLng: number | null;
}) {
  if (!path || path.coordinates.length === 0) {
    return (
      <div className="card">
        <svg viewBox="0 0 360 240" width="100%" role="img" aria-label="Route deviation diagram (no recorded path for this route)">
          <path
            d="M 30 200 C 90 200, 90 120, 150 120 S 250 60, 320 60"
            fill="none"
            stroke="var(--color-brand)"
            strokeWidth="4"
            strokeDasharray="8 6"
            strokeLinecap="round"
          />
          <text x="30" y="192" fontFamily="var(--font-mono)" fontSize="10" fill="var(--color-brand-deep)" textAnchor="start">
            PLANNED ROUTE (no recorded path — legacy route)
          </text>
        </svg>
      </div>
    );
  }

  const driftPoint = driftLat !== null && driftLng !== null ? ([driftLat, driftLng] as [number, number]) : null;
  const center = toLatLng(path.coordinates[0]);
  const latLngPath = path.coordinates.map(toLatLng);

  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <MapContainer center={center} zoom={17} minZoom={14} maxZoom={19} style={{ height: 260, width: '100%' }} attributionControl={false}>
        <TileLayer
          url="https://www.onemap.gov.sg/maps/tiles/Default/{z}/{x}/{y}.png"
          attribution='<img src="https://www.onemap.gov.sg/web-assets/images/logo/om_logo.png" style="height:20px;width:20px"/>&nbsp;<a href="https://www.onemap.gov.sg/" target="_blank">OneMap</a>&nbsp;&copy;contributors&nbsp;&#124;&nbsp;<a href="https://www.sla.gov.sg/" target="_blank">Singapore Land Authority</a>'
        />
        {/* OneMap's logo/link/SLA credit is required by their Terms of Use;
            react-leaflet's default "Leaflet |" prefix in front of it isn't. */}
        <AttributionControl position="bottomright" prefix={false} />

        <FitToScene path={path} driftPoint={driftPoint} />
        <Polyline positions={latLngPath} pathOptions={{ color: '#1FBBB0', weight: 4, dashArray: '8 6' }} />
        <RouteArrowhead points={latLngPath} color="#1FBBB0" />
        {driftPoint && (
          <CircleMarker
            center={driftPoint}
            radius={9}
            pathOptions={{ color: '#E5484D', fillColor: '#E5484D', fillOpacity: 0.9, weight: 2 }}
          />
        )}
      </MapContainer>
      {!driftPoint && (
        <p className="info" style={{ padding: '8px 12px', margin: 0 }}>
          Planned route shown — no real GPS reading for this alert (manually triggered).
        </p>
      )}
    </div>
  );
}
