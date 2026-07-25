import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';

type Elder = { id: string; name: string };

export function CaregiverDashboard() {
  const { session, signOut } = useAuth();
  const [elders, setElders] = useState<Elder[]>([]);
  const [newElderName, setNewElderName] = useState('');
  const [pairingLinks, setPairingLinks] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    refreshElders();
  }, []);

  async function refreshElders() {
    const { data, error } = await supabase.from('elders').select('id, name').order('created_at');
    if (error) setError(error.message);
    else setElders(data ?? []);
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
    const { error: elderError } = await supabase.from('elders').insert({ id: elderId, name: newElderName });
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
    await refreshElders();
    setBusy(false);
  }

  async function handleGenerateLink(elderId: string) {
    setError(null);
    setBusy(true);

    const { data, error } = await supabase.from('pairing_tokens').insert({ elder_id: elderId }).select('token').single();
    if (error || !data) {
      setError(error?.message ?? 'Could not create pairing link');
      setBusy(false);
      return;
    }

    setPairingLinks((prev) => ({ ...prev, [elderId]: `${window.location.origin}/elder/pair/${data.token}` }));
    setBusy(false);
  }

  async function handleCopyLink(elderId: string, link: string) {
    await navigator.clipboard.writeText(link);
    setCopiedId(elderId);
    setTimeout(() => setCopiedId((current) => (current === elderId ? null : current)), 1500);
  }

  return (
    <section id="dashboard" className="page">
      <div className="card stack" style={{ maxWidth: 560 }}>
        <h1>Caregiver dashboard</h1>
        <p className="info">Signed in as {session?.user.email}</p>
        <button type="button" className="btn-link" onClick={signOut}>
          Sign out
        </button>

        <h2>Elders</h2>
        {error && <p className="error">{error}</p>}
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {elders.map((elder) => (
            <li key={elder.id} className="card">
              <p>{elder.name}</p>
              <button type="button" className="btn" disabled={busy} onClick={() => handleGenerateLink(elder.id)}>
                Generate pairing link
              </button>
              {pairingLinks[elder.id] && (
                <div>
                  <span className="mono-label">Pairing link</span>
                  <div className="link-row">
                    <span className="link-text" title={pairingLinks[elder.id]}>
                      {pairingLinks[elder.id]}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => handleCopyLink(elder.id, pairingLinks[elder.id])}
                    >
                      {copiedId === elder.id ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>

        <form onSubmit={handleAddElder}>
          <label className="field">
            <span>New elder's name</span>
            <input type="text" value={newElderName} onChange={(e) => setNewElderName(e.target.value)} required />
          </label>
          <button type="submit" className="btn" disabled={busy}>
            Add elder
          </button>
        </form>

        <p className="info">Route notes and alerts land here next.</p>
      </div>
    </section>
  );
}
