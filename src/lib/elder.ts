export const ELDER_ID_KEY = 'kaki_elder_id';

export function getPairedElderId() {
  return localStorage.getItem(ELDER_ID_KEY);
}
