import { SliderToConfirm } from './SliderToConfirm';

export function CheckInScreen({
  onFine,
  onNeedHelp,
  onTakeSafe,
  caregiverContact,
  offline,
}: {
  onFine: () => void;
  onNeedHelp: () => void;
  // A third, parallel option — not a variant of "I need help". Opens
  // directions to the nearest saved safe location (MRT/police post) and
  // still lets the caregiver know, just rendered calmer on their side (see
  // AlertsPage) since this is deliberate self-directed action, not silence.
  onTakeSafe?: () => void;
  caregiverContact?: { name: string; phone: string | null } | null;
  offline?: boolean;
}) {
  return (
    <section className="phone-screen">
      <span className="walk-progress-label">Check-in</span>
      {offline && <span className="badge badge-warning">No internet connection</span>}

      <div className="walk-middle">
        <p className="checkin-headline">Still doing okay?</p>
        <p className="checkin-subline">You've wandered off your usual path.</p>
      </div>

      <div className="checkin-actions">
        <button type="button" className="btn-senior-danger" onClick={onNeedHelp}>
          I need help
        </button>
        {onTakeSafe && (
          <button type="button" className="btn-senior-outline" onClick={onTakeSafe}>
            Take me somewhere safe
          </button>
        )}
        <SliderToConfirm onConfirm={onFine} label="Slide if you're fine" />
        {caregiverContact?.phone && (
          <a href={`tel:${caregiverContact.phone}`} className="btn-quiet">
            Or call {caregiverContact.name} directly
          </a>
        )}
      </div>
    </section>
  );
}
