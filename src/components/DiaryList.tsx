import { useState } from 'react';
import { dayLabel, durationLabel, type DiaryRow } from '../lib/diary';
import { RoutePlaybackCard } from './route-map/RoutePlaybackCard';

// showPlayback: caregiver's SeniorDiaryTab only, per SHINE-tracker/GPS.md —
// SeniorDiary (the senior's own view) stays the plain flat list, no
// route-replay affordance.
export function DiaryList({ rows, showPlayback = false }: { rows: DiaryRow[]; showPlayback?: boolean }) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (rows.length === 0) {
    return <p className="info">No walks logged yet.</p>;
  }

  return (
    <ul className="diary-list">
      {rows.map((row) => (
        <li key={row.id} className="diary-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
          <div className="link-row" style={{ justifyContent: 'space-between' }}>
            <div>
              <p className="diary-day">{dayLabel(row.started_at)}</p>
              <p className="diary-meta">
                {row.routeName} · {durationLabel(row.started_at, row.ended_at)}
              </p>
            </div>
            <div className="link-row">
              {row.driftCount === 0 ? (
                <span className="badge badge-success">No detours</span>
              ) : (
                <span className="badge badge-warning">
                  {row.driftCount} check-in{row.driftCount === 1 ? '' : 's'}
                </span>
              )}
              {showPlayback && (
                <button type="button" className="btn-link" onClick={() => setExpandedId((id) => (id === row.id ? null : row.id))}>
                  {expandedId === row.id ? 'Hide route' : 'View route'}
                </button>
              )}
            </div>
          </div>
          {showPlayback && expandedId === row.id && (
            <div style={{ marginTop: 12 }}>
              <RoutePlaybackCard routePath={row.routePath} actualPath={row.actualPath} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
