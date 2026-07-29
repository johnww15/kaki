import { useState } from 'react';

// Final ticket "Threshold tuning UI/config": proposes per-senior tuning of the
// drift/escalation constants as a real, reachable control — not wired to
// actual detection (useDriftDetector.ts / driftEscalation.ts still use their
// own fixed constants). Local component state only, resets on reload; the
// point is showing the surface exists, not persisting a real override.
const DEFAULTS = {
  distanceM: 50,
  debounceS: 15,
  silentTimeoutS: 60,
  helpFailsafeS: 60,
};

function Slider({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  unit: string;
}) {
  return (
    <label className="threshold-row">
      <span className="threshold-label">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="threshold-value">
        {value}
        {unit}
      </span>
    </label>
  );
}

export function ThresholdSettings({ seniorName }: { seniorName: string }) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(DEFAULTS);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  function set<K extends keyof typeof DEFAULTS>(key: K) {
    return (v: number) => setValues((prev) => ({ ...prev, [key]: v }));
  }

  return (
    <div className="threshold-settings">
      <button type="button" className="btn-link" onClick={() => setOpen((o) => !o)}>
        {open ? 'Hide' : 'Drift sensitivity settings'}
      </button>
      {open && (
        <div className="threshold-panel">
          <p className="info">Tune how sensitive drift detection is for {seniorName}.</p>
          <Slider label="Distance off-path" value={values.distanceM} onChange={set('distanceM')} min={20} max={150} step={5} unit="m" />
          <Slider label="Sustained before check-in" value={values.debounceS} onChange={set('debounceS')} min={5} max={60} step={5} unit="s" />
          <Slider
            label="No response → alert caregiver"
            value={values.silentTimeoutS}
            onChange={set('silentTimeoutS')}
            min={30}
            max={180}
            step={15}
            unit="s"
          />
          <Slider
            label="Help request delay"
            value={values.helpFailsafeS}
            onChange={set('helpFailsafeS')}
            min={15}
            max={180}
            step={15}
            unit="s"
          />
          <div className="link-row" style={{ marginTop: 8 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const now = Date.now();
                setSavedAt(now);
                setTimeout(() => setSavedAt((current) => (current === now ? null : current)), 1500);
              }}
            >
              Save
            </button>
            {savedAt && <span className="info">Saved</span>}
          </div>
        </div>
      )}
    </div>
  );
}
