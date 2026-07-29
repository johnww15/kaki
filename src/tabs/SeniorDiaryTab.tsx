import { useEffect, useState } from 'react';
import { DiaryList } from '../components/DiaryList';
import { loadDiaryRows, type DiaryRow } from '../lib/diary';
import { useSeniorDashboardContext } from '../pages/SeniorDashboardPage';

export function SeniorDiaryTab() {
  const { seniorId } = useSeniorDashboardContext();
  const [rows, setRows] = useState<DiaryRow[] | null>(null);

  useEffect(() => {
    setRows(null);
    loadDiaryRows(seniorId).then(setRows);
  }, [seniorId]);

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
