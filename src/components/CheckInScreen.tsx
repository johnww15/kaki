import { SliderToConfirm } from './SliderToConfirm';

export function CheckInScreen({ onFine, onNeedHelp }: { onFine: () => void; onNeedHelp: () => void }) {
  return (
    <section className="phone-screen">
      <span className="walk-progress-label">Check-in</span>

      <div className="walk-middle">
        <p className="checkin-headline">Still doing okay?</p>
        <p className="checkin-subline">You've wandered off your usual path.</p>
      </div>

      <div className="checkin-actions">
        <button type="button" className="btn-elder-danger" onClick={onNeedHelp}>
          I need help
        </button>
        <SliderToConfirm onConfirm={onFine} label="Slide if you're fine" />
      </div>
    </section>
  );
}
