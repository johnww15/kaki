import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';

export type CaregiverSenior = { id: string; name: string; phone: string | null };

type SeniorContextValue = {
  seniors: CaregiverSenior[];
  loading: boolean;
  error: string | null;
  refreshSeniors: () => Promise<void>;
};

const SeniorContext = createContext<SeniorContextValue | null>(null);

// Every caregiver page (Seniors, Routes, Diary) needs the same seniors list —
// each used to fetch it independently on mount, meaning switching tabs
// re-ran the identical query. One fetch here, shared via context, instead.
export function SeniorProvider({ children }: { children: ReactNode }) {
  const [seniors, setSeniors] = useState<CaregiverSenior[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function refreshSeniors() {
    const { data, error } = await supabase.from('seniors').select('id, name, phone').order('created_at');
    if (error) setError(error.message);
    else setSeniors(data ?? []);
    setLoading(false);
  }

  useEffect(() => {
    refreshSeniors();
  }, []);

  return <SeniorContext.Provider value={{ seniors, loading, error, refreshSeniors }}>{children}</SeniorContext.Provider>;
}

export function useSeniors() {
  const ctx = useContext(SeniorContext);
  if (!ctx) throw new Error('useSeniors must be used within a SeniorProvider');
  return ctx;
}
