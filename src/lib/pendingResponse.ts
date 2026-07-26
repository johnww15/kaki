const PENDING_KEY = 'kaki_pending_checkin_response';

// Deliberately not the useRouteRecorder buffer/timer shape — that's built
// for a continuous stream of many points. A check-in response is a single
// discrete write: at most one of these is ever pending at a time. See
// SHINE-tracker/GPS.md's network-resilience round for why.
export type PendingResponse = {
  driftEventId: string;
  response: 'ok' | 'help';
  timestamp: string;
};

export function getPendingResponse(): PendingResponse | null {
  const raw = localStorage.getItem(PENDING_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PendingResponse;
  } catch {
    return null;
  }
}

export function setPendingResponse(pending: PendingResponse) {
  localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
}

export function clearPendingResponse() {
  localStorage.removeItem(PENDING_KEY);
}
