import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { useElders } from '../lib/ElderContext';
import { CaregiverLayout } from '../components/CaregiverLayout';

export function CaregiverDashboard() {
  const { session } = useAuth();
  const { elders, error: eldersError, refreshElders } = useElders();
  const [newElderName, setNewElderName] = useState('');
  const [newElderPhone, setNewElderPhone] = useState('');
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

  async function handleAddElder(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);

    // No caregiver has an elder_caregivers link to this elder yet at insert time,
    // so no SELECT policy grants visibility on it — asking Postgres to return the
    // inserted row (via .select()) fails that visibility check and gets reported
    // as an RLS violation on the INSERT itself. Generating the id client-side and
    // skipping .select() avoids needing the row echoed back.
    const elderId = crypto.randomUUID();
    const { error: elderError } = await supabase
      .from('elders')
      .insert({ id: elderId, name: newElderName, phone: newElderPhone || null });
    if (elderError) {
      setError(elderError.message);
      setBusy(false);
      return;
    }

    const { error: linkError } = await supabase
      .from('elder_caregivers')
      .insert({ elder_id: elderId, caregiver_id: session!.user.id });
    if (linkError) {
      setError(linkError.message);
      setBusy(false);
      return;
    }

    setNewElderName('');
    setNewElderPhone('');
    await refreshElders();
    setBusy(false);
  }

  return (
    <CaregiverLayout active="elders">
      <div className="page-header">
        <h1>Elders</h1>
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

      {(error || eldersError) && <p className="error">{error ?? eldersError}</p>}

      <form onSubmit={handleAddElder} className="card" style={{ marginTop: 16 }}>
        <div className="elder-form-fields">
          <label className="field">
            <span>New elder's name</span>
            <input type="text" value={newElderName} onChange={(e) => setNewElderName(e.target.value)} required />
          </label>
          <label className="field">
            <span>Phone (optional)</span>
            <input type="tel" value={newElderPhone} onChange={(e) => setNewElderPhone(e.target.value)} placeholder="+65 9123 4567" />
          </label>
          <button type="submit" className="btn" disabled={busy}>
            Add elder
          </button>
        </div>
      </form>

      <ul className="elder-grid">
        {elders.map((elder) => (
          <li key={elder.id}>
            <Link to={`/dashboard/${elder.id}`} className="elder-card elder-card-link">
              <p style={{ fontWeight: 600 }}>{elder.name}</p>
              <span className="info">{elder.phone ?? 'No phone number on file'}</span>
            </Link>
          </li>
        ))}
      </ul>
    </CaregiverLayout>
  );
}
