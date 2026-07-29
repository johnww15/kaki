// Help-request fail-safe (SHINE-tracker/DECISIONS.md, locked 2026-07-25):
// visual-only pulse, no countdown, tap opens a small action-sheet. The
// senior's normal walking screen stays visible underneath the whole time.
export function HelpFailsafeIndicator({
  open,
  onOpen,
  onClose,
  onSendNow,
  onCancel,
}: {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSendNow: () => void;
  onCancel: () => void;
}) {
  return (
    <>
      <button type="button" className="failsafe-pulse" aria-label="Help request pending" onClick={onOpen}>
        !
      </button>
      {open && (
        <div className="action-sheet-backdrop" onClick={onClose}>
          <div className="action-sheet" onClick={(e) => e.stopPropagation()}>
            <p className="checkin-subline">Still want to send your help request?</p>
            <button type="button" className="btn-senior-danger" onClick={onSendNow}>
              Send now
            </button>
            <button type="button" className="btn-senior-primary" onClick={onCancel}>
              Cancel — I'm okay
            </button>
          </div>
        </div>
      )}
    </>
  );
}
