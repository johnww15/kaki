export const SENIOR_ID_KEY = 'kaki_senior_id';

export function getPairedSeniorId() {
  return localStorage.getItem(SENIOR_ID_KEY);
}

const WALK_SESSION_KEY = 'kaki_walk_session';

export type WalkSession = { walkSessionId: string; routeId: string; stepIndex: number };

export function getWalkSession(): WalkSession | null {
  const raw = localStorage.getItem(WALK_SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as WalkSession;
  } catch {
    return null;
  }
}

export function setWalkSession(session: WalkSession) {
  localStorage.setItem(WALK_SESSION_KEY, JSON.stringify(session));
}

export function clearWalkSession() {
  localStorage.removeItem(WALK_SESSION_KEY);
}
