import { supabase } from './supabase';

// Both durations are the same 60s per current spec (SHINE-tracker/DECISIONS.md
// "Help-request fail-safe", TICKETS.md tier1->tier2 timer) — kept as two named
// constants since they're conceptually distinct and may diverge later via the
// Final "Threshold tuning UI" ticket.
const SILENT_TIMEOUT_MS = 60_000;
export const HELP_FAILSAFE_MS = 60_000;

// Escalates two independent classes of stale tier-1 drift_events to tier 2:
// - senior never responded at all (tier1_responded_at null) past SILENT_TIMEOUT_MS
// - senior tapped "I need help" (tier1_response = 'help') and the fail-safe
//   delay expired past HELP_FAILSAFE_MS without being cancelled/sent-now
//
// Idempotent and side-effect-free if nothing's stale — safe to call from a
// poll on both the senior device (SeniorView) and the caregiver dashboard
// (AlertsPage); whichever notices first wins, the other's write is a no-op
// duplicate (same tier=2, harmless).
export async function escalateStaleDriftEvents() {
  const now = new Date();
  const silentCutoff = new Date(now.getTime() - SILENT_TIMEOUT_MS).toISOString();
  const helpCutoff = new Date(now.getTime() - HELP_FAILSAFE_MS).toISOString();
  const nowIso = now.toISOString();

  await Promise.all([
    supabase
      .from('drift_events')
      .update({ tier: 2, tier2_notified_at: nowIso })
      .eq('tier', 1)
      .is('resolved_at', null)
      .is('tier1_responded_at', null)
      .lt('detected_at', silentCutoff),
    supabase
      .from('drift_events')
      .update({ tier: 2, tier2_notified_at: nowIso })
      .eq('tier', 1)
      .is('resolved_at', null)
      .eq('tier1_response', 'help')
      .lt('tier1_responded_at', helpCutoff),
  ]);
}
