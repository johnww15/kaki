import { useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { ELDER_ID_KEY } from '../lib/elder';

export function ElderPair() {
  const { token } = useParams<{ token: string }>();
  const [status, setStatus] = useState<'checking' | 'done' | 'error'>('checking');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    redeem();
  }, [token]);

  async function redeem() {
    if (!token) {
      setError('Missing pairing link token.');
      setStatus('error');
      return;
    }

    const { data: pairing, error: fetchError } = await supabase
      .from('pairing_tokens')
      .select('elder_id, expires_at, redeemed_at')
      .eq('token', token)
      .maybeSingle();

    if (fetchError || !pairing) {
      setError('Pairing link not found — ask your caregiver for a new one.');
      setStatus('error');
      return;
    }

    // Once claimed, a pairing link is durable — reopening it (new device,
    // browser data cleared, phone reset) re-pairs the same elder rather than
    // being rejected as "already used." The expiry only gates a link that's
    // never been claimed at all, so a stale unopened invite can't dangle
    // forever; once claimed, that time limit no longer applies.
    if (!pairing.redeemed_at) {
      if (new Date(pairing.expires_at) < new Date()) {
        setError('This pairing link expired — ask your caregiver for a new one.');
        setStatus('error');
        return;
      }

      const { error: redeemError } = await supabase
        .from('pairing_tokens')
        .update({ redeemed_at: new Date().toISOString() })
        .eq('token', token)
        .is('redeemed_at', null);
      if (redeemError) {
        setError(redeemError.message);
        setStatus('error');
        return;
      }
    }

    localStorage.setItem(ELDER_ID_KEY, pairing.elder_id);
    setStatus('done');
  }

  if (status === 'done') return <Navigate to="/elder" replace />;

  return (
    <section id="elder-pair" className="page elder-scale">
      <h1>Kaki</h1>
      {status === 'checking' && <p>Pairing this device…</p>}
      {status === 'error' && <p className="error">{error}</p>}
    </section>
  );
}
