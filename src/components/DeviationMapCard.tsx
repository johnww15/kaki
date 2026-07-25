// Abstract SVG deviation diagram — same "no real map tiles" convention as
// RouteMapCard. Planned route vs. actual drift, both dashed per README.
const PLANNED_PATH = 'M 30 200 C 90 200, 90 120, 150 120 S 250 60, 320 60';
const DEVIATION_PATH = 'M 150 120 C 170 160, 190 190, 230 210';

export function DeviationMapCard() {
  return (
    <div className="card">
      <svg viewBox="0 0 360 240" width="100%" role="img" aria-label="Route deviation diagram">
        <path d={PLANNED_PATH} fill="none" stroke="var(--color-brand)" strokeWidth="4" strokeDasharray="8 6" strokeLinecap="round" />
        <path d={DEVIATION_PATH} fill="none" stroke="var(--color-danger)" strokeWidth="4" strokeDasharray="8 6" strokeLinecap="round" />

        <circle cx="230" cy="210" r="7" fill="var(--color-danger)" />
        <text x="230" y="228" fontFamily="var(--font-mono)" fontSize="10" fill="var(--color-danger-deep)" textAnchor="middle">
          CURRENT POSITION
        </text>

        <text x="30" y="192" fontFamily="var(--font-mono)" fontSize="10" fill="var(--color-brand-deep)" textAnchor="start">
          PLANNED ROUTE
        </text>
      </svg>
    </div>
  );
}
