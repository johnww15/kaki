import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useSeniors } from '../contexts/SeniorContext';
import { CaregiverLayout } from '../components/CaregiverLayout';

export function CaregiverDashboard() {
  const { session } = useAuth();
  const { seniors, error: seniorsError, refreshSeniors } = useSeniors();
  const [newSeniorName, setNewSeniorName] = useState('');
  const [newSeniorPhone, setNewSeniorPhone] = useState('');
  const [myPhone, setMyPhone] = useState<string | null>(null);
  const [editingMyPhone, setEditingMyPhone] = useState(false);
  const [editMyPhone, setEditMyPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!session) return;
    supabase
      .from('caregivers')
      .select('phone')
      .eq('id', session.user.id)
      .single()
      .then(({ data }) => setMyPhone(data?.phone ?? null));
  }, [session]);

  async function handleSaveMyPhone() {
    if (!session) return;
    setBusy(true);
    const { error } = await supabase.from('caregivers').update({ phone: editMyPhone || null }).eq('id', session.user.id);
    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }
    setMyPhone(editMyPhone || null);
    setEditingMyPhone(false);
    setBusy(false);
  }

  async function handleAddSenior(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);

    // No caregiver has a senior_caregivers link to this senior yet at insert time,
    // so no SELECT policy grants visibility on it — asking Postgres to return the
    // inserted row (via .select()) fails that visibility check and gets reported
    // as an RLS violation on the INSERT itself. Generating the id client-side and
    // skipping .select() avoids needing the row echoed back.
    const seniorId = crypto.randomUUID();
    const { error: seniorError } = await supabase
      .from('seniors')
      .insert({ id: seniorId, name: newSeniorName, phone: newSeniorPhone || null });
    if (seniorError) {
      setError(seniorError.message);
      setBusy(false);
      return;
    }

    const { error: linkError } = await supabase
      .from('senior_caregivers')
      .insert({ senior_id: seniorId, caregiver_id: session!.user.id });
    if (linkError) {
      setError(linkError.message);
      setBusy(false);
      return;
    }

    setNewSeniorName('');
    setNewSeniorPhone('');
    await refreshSeniors();
    setBusy(false);
  }

  return (
    <CaregiverLayout active="seniors">
      <div className="page-header">
        <h1>Seniors</h1>
        <p>Signed in as {session?.user.email}</p>
        {editingMyPhone ? (
          <div className="link-row" style={{ marginTop: 8, maxWidth: 320 }}>
            <input
              type="tel"
              value={editMyPhone}
              onChange={(e) => setEditMyPhone(e.target.value)}
              placeholder="+65 9123 4567"
              style={{ background: 'var(--color-bg-light)', border: 'none', borderRadius: 8, padding: '10px 12px', fontSize: 15, flex: 1 }}
            />
            <button type="button" className="btn btn-sm" disabled={busy} onClick={handleSaveMyPhone}>
              Save
            </button>
            <button type="button" className="btn-link" onClick={() => setEditingMyPhone(false)}>
              Cancel
            </button>
          </div>
        ) : (
          <div className="link-row" style={{ marginTop: 8 }}>
            <span className="info">Your phone: {myPhone ?? 'not set'}</span>
            <button
              type="button"
              className="btn-link"
              onClick={() => {
                setEditMyPhone(myPhone ?? '');
                setEditingMyPhone(true);
              }}
            >
              Edit
            </button>
          </div>
        )}
      </div>

      {(error || seniorsError) && <p className="error">{error ?? seniorsError}</p>}

      <form onSubmit={handleAddSenior} className="card" style={{ marginTop: 16 }}>
        <div className="senior-form-fields">
          <label className="field">
            <span>New senior's name</span>
            <input type="text" value={newSeniorName} onChange={(e) => setNewSeniorName(e.target.value)} required />
          </label>
          <label className="field">
            <span>Phone (optional)</span>
            <input type="tel" value={newSeniorPhone} onChange={(e) => setNewSeniorPhone(e.target.value)} placeholder="+65 9123 4567" />
          </label>
          <button type="submit" className="btn" disabled={busy}>
            Add senior
          </button>
        </div>
      </form>

      <ul className="senior-grid">
        {seniors.map((senior) => (
          <li key={senior.id}>
            <Link to={`/dashboard/${senior.id}`} className="senior-card senior-card-link">
              <p style={{ fontWeight: 600 }}>{senior.name}</p>
              <span className="info">{senior.phone ?? 'No phone number on file'}</span>
            </Link>
          </li>
        ))}
      </ul>
    </CaregiverLayout>
  );
}
