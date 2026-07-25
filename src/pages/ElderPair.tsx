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
    if (pairing.redeemed_at) {
      setError('This pairing link was already used — ask your caregiver for a new one.');
      setStatus('error');
      return;
    }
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
