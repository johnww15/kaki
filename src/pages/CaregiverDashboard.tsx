import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';

type Elder = { id: string; name: string };

export function CaregiverDashboard() {
  const { session, signOut } = useAuth();
  const [elders, setElders] = useState<Elder[]>([]);
  const [newElderName, setNewElderName] = useState('');
  const [pairingLinks, setPairingLinks] = useState<Record<string, string>>({});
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

  return (
    <section id="dashboard">
      <h1>Caregiver dashboard</h1>
      <p>Signed in as {session?.user.email}</p>
      <button type="button" onClick={signOut}>
        Sign out
      </button>

      <h2>Elders</h2>
      {error && <p className="error">{error}</p>}
      <ul>
        {elders.map((elder) => (
          <li key={elder.id}>
            {elder.name}
            <button type="button" disabled={busy} onClick={() => handleGenerateLink(elder.id)}>
              Generate pairing link
            </button>
            {pairingLinks[elder.id] && (
              <p>
                Pairing link (single use, expires in 7 days):{' '}
                <a href={pairingLinks[elder.id]}>{pairingLinks[elder.id]}</a>
              </p>
            )}
          </li>
        ))}
      </ul>

      <form onSubmit={handleAddElder}>
        <label>
          New elder's name
          <input type="text" value={newElderName} onChange={(e) => setNewElderName(e.target.value)} required />
        </label>
        <button type="submit" disabled={busy}>
          Add elder
        </button>
      </form>

      <p>Route notes and alerts land here next.</p>
    </section>
  );
}
