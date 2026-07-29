import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useSeniors } from '../contexts/SeniorContext';
import { ThresholdSettings } from '../components/ThresholdSettings';
import { loadDiaryRows, type DiaryRow } from '../lib/diary';
import { useSeniorDashboardContext } from '../pages/SeniorDashboardPage';

// Same weekly rollup as the old caregiver-only DiaryPage — computed from the
// same rows loadDiaryRows already fetched, no separate query.
function WeeklyStats({ rows }: { rows: DiaryRow[] }) {
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const thisWeek = rows.filter((row) => new Date(row.started_at).getTime() >= sevenDaysAgo);

  if (thisWeek.length === 0) {
    return <p className="info">No walks logged this week.</p>;
  }

  const clean = thisWeek.filter((row) => row.driftCount === 0).length;
  const withCheckins = thisWeek.length - clean;

  return (
    <p className="diary-stats">
      {thisWeek.length} walk{thisWeek.length === 1 ? '' : 's'} this week · {clean} clean · {withCheckins} with check-in
      {withCheckins === 1 ? '' : 's'}
    </p>
  );
}

export function SeniorOverviewTab() {
  const { seniorId, seniorName, seniorPhone } = useSeniorDashboardContext();
  const { refreshSeniors } = useSeniors();

  const [editingPhone, setEditingPhone] = useState(false);
  const [phoneInput, setPhoneInput] = useState(seniorPhone ?? '');
  const [pairingLink, setPairingLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [rows, setRows] = useState<DiaryRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setRows(null);
    setPairingLink(null);
    loadDiaryRows(seniorId).then(setRows);
  }, [seniorId]);

  async function handleSavePhone() {
    setError(null);
    setBusy(true);
    const { error } = await supabase.from('seniors').update({ phone: phoneInput || null }).eq('id', seniorId);
    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }
    setEditingPhone(false);
    await refreshSeniors();
    setBusy(false);
  }

  async function handleGenerateLink() {
    setError(null);
    setBusy(true);

    // Pairing links are durable once claimed (see SeniorPair.tsx) — reuse the
    // senior's existing usable token instead of minting a new one every click,
    // so re-showing the link for a device that lost its pairing is the same
    // link as before, not a fresh one that orphans the old device's pairing.
    const { data: existing, error: existingError } = await supabase
      .from('pairing_tokens')
      .select('token, expires_at, redeemed_at')
      .eq('senior_id', seniorId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existingError) {
      setError(existingError.message);
      setBusy(false);
      return;
    }

    const stillUsable = existing && (existing.redeemed_at || new Date(existing.expires_at) > new Date());
    if (stillUsable) {
      setPairingLink(`${window.location.origin}/senior/pair/${existing.token}`);
      setBusy(false);
      return;
    }

    const { data, error } = await supabase.from('pairing_tokens').insert({ senior_id: seniorId }).select('token').single();
    if (error || !data) {
      setError(error?.message ?? 'Could not create pairing link');
      setBusy(false);
      return;
    }

    setPairingLink(`${window.location.origin}/senior/pair/${data.token}`);
    setBusy(false);
  }

  async function handleCopyLink() {
    if (!pairingLink) return;
    await navigator.clipboard.writeText(pairingLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div style={{ marginTop: 16, maxWidth: 480, display: 'flex', flexDirection: 'column', gap: 16 }}>
      {error && <p className="error">{error}</p>}

      <div className="card">
        {editingPhone ? (
          <div className="link-row" style={{ marginBottom: 12 }}>
            <input
              type="tel"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="+65 9123 4567"
              style={{ background: 'var(--color-bg-light)', border: 'none', borderRadius: 8, padding: '10px 12px', fontSize: 15, flex: 1 }}
            />
            <button type="button" className="btn btn-sm" disabled={busy} onClick={handleSavePhone}>
              Save
            </button>
            <button type="button" className="btn-link" onClick={() => setEditingPhone(false)}>
              Cancel
            </button>
          </div>
        ) : (
          <div className="link-row" style={{ marginBottom: 12 }}>
            <span className="info" style={{ flex: 1 }}>
              {seniorPhone ?? 'No phone number on file'}
            </span>
            <button
              type="button"
              className="btn-link"
              onClick={() => {
                setPhoneInput(seniorPhone ?? '');
                setEditingPhone(true);
              }}
            >
              Edit
            </button>
          </div>
        )}

        <button type="button" className="btn btn-sm" disabled={busy} onClick={handleGenerateLink}>
          Get pairing link
        </button>
        {pairingLink && (
          <div style={{ marginTop: 12 }}>
            <span className="mono-label">Pairing link</span>
            <div className="link-row">
              <span className="link-text" title={pairingLink}>
                {pairingLink}
              </span>
              <button type="button" className="btn btn-sm" onClick={handleCopyLink}>
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <ThresholdSettings seniorName={seniorName} />
      </div>

      <div className="card">{rows === null ? <p className="info">Loading…</p> : <WeeklyStats rows={rows} />}</div>
    </div>
  );
}
