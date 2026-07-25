import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from './supabase';

export type CaregiverElder = { id: string; name: string; phone: string | null };

type ElderContextValue = {
  elders: CaregiverElder[];
  loading: boolean;
  error: string | null;
  refreshElders: () => Promise<void>;
};

const ElderContext = createContext<ElderContextValue | null>(null);

// Every caregiver page (Elders, Routes, Diary) needs the same elders list —
// each used to fetch it independently on mount, meaning switching tabs
// re-ran the identical query. One fetch here, shared via context, instead.
export function ElderProvider({ children }: { children: ReactNode }) {
  const [elders, setElders] = useState<CaregiverElder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function refreshElders() {
    const { data, error } = await supabase.from('elders').select('id, name, phone').order('created_at');
    if (error) setError(error.message);
    else setElders(data ?? []);
    setLoading(false);
  }

  useEffect(() => {
    refreshElders();
  }, []);

  return <ElderContext.Provider value={{ elders, loading, error, refreshElders }}>{children}</ElderContext.Provider>;
}

export function useElders() {
  const ctx = useContext(ElderContext);
  if (!ctx) throw new Error('useElders must be used within an ElderProvider');
  return ctx;
}
