// Abstract SVG route diagram. Originally the design brief's stated intent for
// ALL routes (starting/README.md's "Assets" section) — superseded 2026-07-26:
// real Leaflet/OneMap tiles (RecordingMapLabeler) are now the standard
// whenever a route has a recorded path. This fallback only remains for
// legacy routes created before that (no `path`, so no map data to draw) —
// new routes can no longer be created without one (see RoutesPage.tsx).
const ROAD_PATH = 'M 30 210 C 90 210, 90 130, 150 130 S 250 60, 320 60';

const MARKER_POSITIONS = [
  { x: 90, y: 170 },
  { x: 150, y: 130 },
  { x: 215, y: 95 },
  { x: 280, y: 70 },
];

export function RouteMapCard({ stopCount }: { stopCount: number }) {
  const markers = MARKER_POSITIONS.slice(0, Math.min(stopCount, MARKER_POSITIONS.length));

  return (
    <div className="card">
      <svg viewBox="0 0 360 240" width="100%" role="img" aria-label="Abstract route map">
        <ellipse cx="150" cy="130" rx="90" ry="60" fill="var(--color-bg-tint)" opacity="0.6" />
        <path d={ROAD_PATH} fill="none" stroke="var(--color-taupe)" strokeWidth="6" strokeLinecap="round" />

        {markers.map((m, i) => (
          <g key={i}>
            <circle cx={m.x} cy={m.y} r="6" fill="var(--color-sage)" />
            <text
              x={m.x}
              y={m.y - 12}
              fontFamily="var(--font-mono)"
              fontSize="10"
              fill="var(--color-muted)"
              textAnchor="middle"
            >
              STOP {i + 1}
            </text>
          </g>
        ))}

        <circle cx="30" cy="210" r="10" fill="none" stroke="var(--color-brand)" strokeWidth="1.5" strokeDasharray="3 3" />
        <circle cx="30" cy="210" r="6" fill="var(--color-brand)" />
        <text x="30" y="228" fontFamily="var(--font-mono)" fontSize="10" fill="var(--color-brand-deep)" textAnchor="middle">
          START
        </text>
      </svg>
    </div>
  );
}
