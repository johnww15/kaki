import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getPairedElderId } from '../lib/elder';
import { loadDiaryRows, type DiaryRow } from '../lib/diary';
import { DiaryList } from '../components/DiaryList';

export function ElderDiary() {
  const elderId = getPairedElderId();
  const [rows, setRows] = useState<DiaryRow[] | null>(null);

  useEffect(() => {
    if (!elderId) return;
    loadDiaryRows(elderId).then(setRows);
  }, [elderId]);

  if (!elderId) {
    return (
      <section className="page elder-scale">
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
        <Link to="/elder" className="btn-link">
          Back to walk
        </Link>
      </div>
    </section>
  );
}
