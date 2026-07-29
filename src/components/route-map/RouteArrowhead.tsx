import { Marker } from 'react-leaflet';
import L from 'leaflet';
import { bearingDeg } from '../../lib/geo';

// Direction cue at the end of a drawn route — points where the path heads,
// using the bearing of its final segment. Points must be Leaflet-space
// [lat, lng] pairs (caller does the GeoJSON [lng, lat] conversion).
export function RouteArrowhead({ points, color }: { points: [number, number][]; color: string }) {
  if (points.length < 2) return null;
  const end = points[points.length - 1];
  const bearing = bearingDeg(points[points.length - 2], end);
  const icon = L.divIcon({
    className: 'route-arrowhead',
    html: `<svg width="16" height="16" viewBox="0 0 16 16" style="transform: rotate(${bearing}deg)"><path d="M8 0 L14 14 L8 10 L2 14 Z" fill="${color}"/></svg>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
  return <Marker position={end} icon={icon} interactive={false} />;
}
