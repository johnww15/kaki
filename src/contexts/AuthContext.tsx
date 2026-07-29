import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

type AuthContextValue = {
  session: Session | null;
  loading: boolean;
  signUp: (email: string, password: string, name: string, phone: string) => Promise<{ error: string | null; needsEmailConfirm: boolean }>;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

// Stashed here because signUp can complete before email confirmation —
// no authenticated session (and thus no auth.uid() for the RLS check) exists
// until the user actually confirms and signs in, so the caregivers row has
// to be created then, not at signUp time.
const PENDING_NAME_KEY = 'kaki_pending_caregiver_name';
const PENDING_PHONE_KEY = 'kaki_pending_caregiver_phone';

async function ensureCaregiverRow(id: string, name: string | null, phone: string | null) {
  const { data: existing, error: selectError } = await supabase
    .from('caregivers')
    .select('id')
    .eq('id', id)
    .maybeSingle();
  if (selectError) return { error: selectError.message };
  if (existing) return { error: null };

  const { error: insertError } = await supabase.from('caregivers').insert({ id, name: name ?? 'Caregiver', phone: phone || null });
  return { error: insertError?.message ?? null };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (event === 'SIGNED_IN' && newSession) {
        // Hold session (and thus every screen gated on it, e.g. ProtectedRoute)
        // until the caregivers row is confirmed to exist — a caregiver acting
        // fast enough (e.g. adding a senior right after signup) could otherwise
        // beat this and hit a senior_caregivers FK violation.
        const pendingName = localStorage.getItem(PENDING_NAME_KEY);
        const pendingPhone = localStorage.getItem(PENDING_PHONE_KEY);
        ensureCaregiverRow(newSession.user.id, pendingName, pendingPhone).then(({ error }) => {
          if (!error) {
            localStorage.removeItem(PENDING_NAME_KEY);
            localStorage.removeItem(PENDING_PHONE_KEY);
          }
          setSession(newSession);
        });
        return;
      }
      setSession(newSession);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  async function signUp(email: string, password: string, name: string, phone: string) {
    localStorage.setItem(PENDING_NAME_KEY, name);
    localStorage.setItem(PENDING_PHONE_KEY, phone);
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) return { error: error.message, needsEmailConfirm: false };
    return { error: null, needsEmailConfirm: !data.session };
  }

  async function signIn(email: string, password: string) {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error?.message ?? null };
  }

  async function signOut() {
    await supabase.auth.signOut();
  }

  return (
    <AuthContext.Provider value={{ session, loading, signUp, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
