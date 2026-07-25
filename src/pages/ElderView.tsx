import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { getPairedElderId } from '../lib/elder';

export function ElderView() {
  const elderId = getPairedElderId();
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    if (!elderId) return;
    supabase
      .from('elders')
      .select('name')
      .eq('id', elderId)
      .single()
      .then(({ data }) => setName(data?.name ?? null));
  }, [elderId]);

  if (!elderId) {
    return (
      <section id="elder" className="page elder-scale">
        <h1>Kaki</h1>
        <p>This device isn't paired yet — ask your caregiver for a pairing link.</p>
      </section>
    );
  }

  return (
    <section id="elder" className="page elder-scale">
      <h1>Kaki</h1>
      <p>Hi{name ? `, ${name}` : ''}. Walking instructions land here next.</p>
    </section>
  );
}
