import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

const THUMB_SIZE = 56;
const TRACK_PADDING = 4;
const CONFIRM_THRESHOLD = 0.85;

export function SliderToConfirm({ onConfirm, label }: { onConfirm: () => void; label: string }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragState = useRef<{ startX: number; startOffset: number; maxOffset: number } | null>(null);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  function handlePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    const track = trackRef.current;
    if (!track || confirmed) return;
    const maxOffset = track.clientWidth - THUMB_SIZE - TRACK_PADDING * 2;
    dragState.current = { startX: e.clientX, startOffset: offset, maxOffset };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragState.current) return;
    const { startX, startOffset, maxOffset } = dragState.current;
    setOffset(Math.min(maxOffset, Math.max(0, startOffset + (e.clientX - startX))));
  }

  function handlePointerUp() {
    const state = dragState.current;
    if (!state) return;
    dragState.current = null;
    setDragging(false);

    if (offset >= state.maxOffset * CONFIRM_THRESHOLD) {
      setOffset(state.maxOffset);
      setConfirmed(true);
      onConfirm();
    } else {
      setOffset(0);
    }
  }

  return (
    <div ref={trackRef} className={`slider-track${confirmed ? ' confirmed' : ''}`}>
      <span className="slider-label">{confirmed ? "Got it, glad you're okay" : label}</span>
      <div
        className="slider-thumb"
        style={{ transform: `translateX(${offset}px)`, transition: dragging ? 'none' : 'transform 200ms ease' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        →
      </div>
    </div>
  );
}
