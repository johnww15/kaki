import { supabase } from './supabase';

type GeoJsonLineString = { type: 'LineString'; coordinates: [number, number][] };

export type DiaryRow = {
  id: string;
  started_at: string;
  ended_at: string | null;
  routeName: string;
  driftCount: number;
  routePath: GeoJsonLineString | null;
  actualPath: GeoJsonLineString | null;
};

type WalkSessionRow = {
  id: string;
  started_at: string;
  ended_at: string | null;
  routes: { name: string; path: GeoJsonLineString | null } | null;
  drift_events: { id: string }[] | null;
  actual_path: GeoJsonLineString | null;
};

export async function loadDiaryRows(seniorId: string): Promise<DiaryRow[]> {
  const { data, error } = await supabase
    .from('walk_sessions')
    .select('id, started_at, ended_at, routes(name, path), drift_events(id), actual_path')
    .eq('senior_id', seniorId)
    .order('started_at', { ascending: false });
  if (error || !data) return [];

  return (data as unknown as WalkSessionRow[]).map((row) => ({
    id: row.id,
    started_at: row.started_at,
    ended_at: row.ended_at,
    routeName: row.routes?.name ?? 'Walk',
    driftCount: row.drift_events?.length ?? 0,
    routePath: row.routes?.path ?? null,
    actualPath: row.actual_path,
  }));
}

export function dayLabel(iso: string) {
  return new Date(iso).toLocaleDateString('en-SG', { weekday: 'long', day: 'numeric', month: 'short' });
}

export function durationLabel(startedAt: string, endedAt: string | null) {
  if (!endedAt) return 'In progress';
  const minutes = Math.max(1, Math.round((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 60000));
  return `${minutes} min`;
}
