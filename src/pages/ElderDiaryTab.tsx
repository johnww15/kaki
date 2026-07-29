import { useEffect, useState } from 'react';
import { DiaryList } from '../components/DiaryList';
import { loadDiaryRows, type DiaryRow } from '../lib/diary';
import { useElderDashboardContext } from './ElderDashboardPage';

export function ElderDiaryTab() {
  const { elderId } = useElderDashboardContext();
  const [rows, setRows] = useState<DiaryRow[] | null>(null);

  useEffect(() => {
    setRows(null);
    loadDiaryRows(elderId).then(setRows);
  }, [elderId]);

  return (
    <div style={{ maxWidth: 500, marginTop: 16 }}>
      {rows === null ? (
        <p className="info">Loading…</p>
      ) : (
        <div className="card">
          <DiaryList rows={rows} showPlayback />
        </div>
      )}
    </div>
  );
}
