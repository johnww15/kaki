import { supabase } from './supabase';
import { haversineMeters } from './geo';

export type SafeLocation = { id: string; name: string; lat: number; lng: number };

export async function loadSafeLocations(): Promise<SafeLocation[]> {
  const { data, error } = await supabase.from('safe_locations').select('id, name, lat, lng').order('name');
  if (error || !data) return [];
  return data;
}

// haversineMeters takes [lng, lat] pairs (GeoJSON order) — see lib/geo.ts.
export function findNearestSafeLocation(lat: number, lng: number, locations: SafeLocation[]): SafeLocation | null {
  if (locations.length === 0) return null;
  let nearest = locations[0];
  let nearestDist = haversineMeters([lng, lat], [nearest.lng, nearest.lat]);
  for (const candidate of locations.slice(1)) {
    const dist = haversineMeters([lng, lat], [candidate.lng, candidate.lat]);
    if (dist < nearestDist) {
      nearest = candidate;
      nearestDist = dist;
    }
  }
  return nearest;
}

export function safeNavUrl(originLat: number, originLng: number, destLat: number, destLng: number) {
  return `https://www.google.com/maps/dir/?api=1&origin=${originLat},${originLng}&destination=${destLat},${destLng}&travelmode=walking`;
}
