import { supabase } from './supabase';

const CONTACTS_KEY = 'kaki_caregiver_contacts';

export type CaregiverContact = { name: string; phone: string | null };

export function getCachedCaregiverContacts(): CaregiverContact[] {
  const raw = localStorage.getItem(CONTACTS_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as CaregiverContact[];
  } catch {
    return [];
  }
}

function setCachedCaregiverContacts(contacts: CaregiverContact[]) {
  localStorage.setItem(CONTACTS_KEY, JSON.stringify(contacts));
}

// Fetched fresh whenever there's network, cached so the direct-call fallback
// still works if the elder later opens a check-in with no connection at all —
// the whole point is this needs to survive being fully offline (see GPS.md).
export async function fetchAndCacheCaregiverContacts(elderId: string): Promise<CaregiverContact[]> {
  const { data, error } = await supabase
    .from('elder_caregivers')
    .select('caregivers(name, phone)')
    .eq('elder_id', elderId);
  if (error || !data) return getCachedCaregiverContacts();

  const contacts = (data as unknown as { caregivers: CaregiverContact | null }[])
    .map((row) => row.caregivers)
    .filter((c): c is CaregiverContact => c !== null);
  setCachedCaregiverContacts(contacts);
  return contacts;
}
