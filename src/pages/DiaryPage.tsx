import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { CaregiverLayout } from '../components/CaregiverLayout';
import { DiaryList } from '../components/DiaryList';
import { loadDiaryRows, type DiaryRow } from '../lib/diary';

type Elder = { id: string; name: string };

// Consolidated counts above the day-by-day list — computed from the same
// rows loadDiaryRows already fetched, no separate query. Caregiver-only:
// the elder's own diary (ElderDiary) stays the simple flat list per README's
// lower-stakes personal-view framing for that screen.
function DiaryStats({ rows }: { rows: DiaryRow[] }) {
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const thisWeek = rows.filter((row) => new Date(row.started_at).getTime() >= sevenDaysAgo);

  if (thisWeek.length === 0) {
    return <p className="info">No walks logged this week.</p>;
  }

  const clean = thisWeek.filter((row) => row.driftCount === 0).length;
  const withCheckins = thisWeek.length - clean;

  return (
    <p className="diary-stats">
      {thisWeek.length} walk{thisWeek.length === 1 ? '' : 's'} this week · {clean} clean · {withCheckins} with check-in
      {withCheckins === 1 ? '' : 's'}
    </p>
  );
}

export function DiaryPage() {
  const [elders, setElders] = useState<Elder[]>([]);
  const [selectedElderId, setSelectedElderId] = useState<string | null>(null);
  const [rows, setRows] = useState<DiaryRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase
      .from('elders')
      .select('id, name')
      .order('created_at')
      .then(({ data, error }) => {
        if (error) setError(error.message);
        else {
          setElders(data ?? []);
          if (data && data.length > 0) setSelectedElderId((current) => current ?? data[0].id);
        }
      });
  }, []);

  useEffect(() => {
    if (!selectedElderId) return;
    setRows(null);
    loadDiaryRows(selectedElderId).then(setRows);
  }, [selectedElderId]);

  const selectedElder = elders.find((e) => e.id === selectedElderId);

  return (
    <CaregiverLayout active="diary">
      <div className="page-header">
        <h1>Diary</h1>
        <p>{selectedElder ? `${selectedElder.name}'s walks this week` : 'Pick an elder to view their diary.'}</p>
      </div>

      {elders.length > 1 && (
        <label className="field" style={{ maxWidth: 320 }}>
          <span>Elder</span>
          <select
            value={selectedElderId ?? ''}
            onChange={(e) => setSelectedElderId(e.target.value)}
            style={{ background: 'var(--color-bg-light)', border: 'none', borderRadius: 8, padding: '10px 12px', fontSize: 15 }}
          >
            {elders.map((elder) => (
              <option key={elder.id} value={elder.id}>
                {elder.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {error && <p className="error">{error}</p>}
      {elders.length === 0 && <p className="info">No elders yet — add one from the Elders tab first.</p>}

      {selectedElderId && (
        <div style={{ maxWidth: 500, marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {rows === null ? (
            <p className="info">Loading…</p>
          ) : (
            <>
              <DiaryStats rows={rows} />
              <div className="card">
                <DiaryList rows={rows} />
              </div>
            </>
          )}
        </div>
      )}
    </CaregiverLayout>
  );
}
