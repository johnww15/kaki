import { SliderToConfirm } from './SliderToConfirm';

export function CheckInScreen({
  onFine,
  onNeedHelp,
  caregiverContact,
  offline,
}: {
  onFine: () => void;
  onNeedHelp: () => void;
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
