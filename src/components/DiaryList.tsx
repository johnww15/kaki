import { dayLabel, durationLabel, type DiaryRow } from '../lib/diary';

export function DiaryList({ rows }: { rows: DiaryRow[] }) {
  if (rows.length === 0) {
    return <p className="info">No walks logged yet.</p>;
  }

  return (
    <ul className="diary-list">
      {rows.map((row) => (
        <li key={row.id} className="diary-row">
          <div>
            <p className="diary-day">{dayLabel(row.started_at)}</p>
            <p className="diary-meta">
              {row.routeName} · {durationLabel(row.started_at, row.ended_at)}
            </p>
          </div>
          {row.driftCount === 0 ? (
            <span className="badge badge-success">No detours</span>
          ) : (
            <span className="badge badge-warning">
              {row.driftCount} check-in{row.driftCount === 1 ? '' : 's'}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
