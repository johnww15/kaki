import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getPairedSeniorId } from '../lib/senior';
import { loadDiaryRows, type DiaryRow } from '../lib/diary';
import { DiaryList } from '../components/DiaryList';

export function SeniorDiary() {
  const seniorId = getPairedSeniorId();
  const [rows, setRows] = useState<DiaryRow[] | null>(null);

  useEffect(() => {
    if (!seniorId) return;
    loadDiaryRows(seniorId).then(setRows);
  }, [seniorId]);

  if (!seniorId) {
    return (
      <section className="page senior-scale">
        <h1>Kaki</h1>
        <p>This device isn't paired yet — ask your caregiver for a pairing link.</p>
      </section>
    );
  }

  return (
    <section className="page" style={{ alignItems: 'stretch' }}>
      <div className="card stack" style={{ maxWidth: 420, width: '100%' }}>
        <h1 style={{ fontSize: 24 }}>This week's walks</h1>
        {rows === null ? <p className="info">Loading…</p> : <DiaryList rows={rows} />}
        <Link to="/senior" className="btn-link">
          Back to walk
        </Link>
      </div>
    </section>
  );
}
