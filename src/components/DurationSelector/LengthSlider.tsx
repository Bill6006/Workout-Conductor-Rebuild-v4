import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { DURATION_CHOICES } from '../../engine/duration/duration';
import type { DurationChoice } from '../../engine/workout/types';
import styles from './DurationSelector.module.css';

interface LengthSliderProps {
  choice: DurationChoice;
  defaultMinutes: number;
  /** The label and the select: what a keyboard and a screen reader use, laid under the slider. */
  children: ReactNode;
  onPick: (choice: DurationChoice) => unknown;
}

/** Where a stop sits along the groove, in hundredths. */
const stopAt = (index: number) => ((index + 0.5) / DURATION_CHOICES.length) * 100;

/** How far a finger moves before it is a drag and no longer a tap. */
const DRAG_PX = 6;

/**
 * Knurl's workout length: a knurled puck in a groove with a stop for each length. Tap a stop or
 * drag the puck; the length changes as the finger lifts, once, as the dropdown changes it. The
 * dropdown itself stays under it, unseen, for a keyboard and a screen reader. A swipe up or down
 * that starts here still scrolls the page and changes nothing.
 */
export function LengthSlider({ choice, defaultMinutes, children, onPick }: LengthSliderProps) {
  const surface = useRef<HTMLDivElement>(null);
  /** The finger being followed: a second one laid beside it is no part of this. */
  const from = useRef<{ finger: number; x: number; y: number; dragged: boolean } | null>(null);
  /** The stop under the finger, or the one picked while the session is being rebuilt. */
  const [held, setHeld] = useState<number | null>(null);
  const chosen = DURATION_CHOICES.indexOf(choice);
  const at = held ?? chosen;

  const nearest = (clientX: number): number => {
    const box = surface.current?.getBoundingClientRect();
    if (!box || box.width === 0) return chosen;
    const index = Math.floor(((clientX - box.left) / box.width) * DURATION_CHOICES.length);
    return Math.max(0, Math.min(DURATION_CHOICES.length - 1, index));
  };

  // Chrome goes on flinging the page by a drag that never moved it, and then takes the next tap for
  // the one that stops it, wherever that is (docs/reports/knurl-dials.md). A drag along the groove
  // flings nothing; one up or down is still the page's.
  useEffect(() => {
    const along = surface.current;
    const claim = (event: TouchEvent) => {
      const [finger] = event.touches;
      const start = from.current;
      if (!start?.dragged || !finger || event.touches.length > 1 || !event.cancelable) return;
      if (Math.abs(finger.clientX - start.x) > Math.abs(finger.clientY - start.y))
        event.preventDefault();
    };
    along?.addEventListener('touchmove', claim, { passive: false });
    return () => along?.removeEventListener('touchmove', claim);
  }, []);

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    from.current = {
      finger: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      dragged: false,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const start = from.current;
    if (start?.finger !== event.pointerId) return;
    if (!start.dragged && Math.abs(event.clientX - start.x) < DRAG_PX) return;
    start.dragged = true;
    setHeld(nearest(event.clientX));
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    if (from.current?.finger !== event.pointerId) return;
    from.current = null;
    const index = nearest(event.clientX);
    const picked = DURATION_CHOICES[index];
    if (picked === undefined || index === chosen) {
      setHeld(null);
      return;
    }
    setHeld(index);
    // The puck waits on the new stop until the rebuilt session says its own length.
    const settle = () => setHeld(null);
    void Promise.resolve(onPick(picked)).then(settle, settle);
  };
  const cancel = (event: PointerEvent<HTMLDivElement>) => {
    if (from.current?.finger !== event.pointerId) return;
    from.current = null;
    setHeld(null);
  };

  return (
    <div className={styles.slider}>
      {children}
      <div
        ref={surface}
        className={styles.surface}
        aria-hidden="true"
        data-testid="length-slider"
        // Tapped at one stop it can be dragged on from there at once (`guardStrayPress`).
        data-tap="length"
        style={{ '--at': `${stopAt(at)}%` } as CSSProperties}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={cancel}
      >
        <i className={styles.groove} />
        {DURATION_CHOICES.map((option, index) => (
          <span
            key={String(option)}
            className={styles.stop}
            data-on={index === at ? 'true' : undefined}
            style={{ left: `${stopAt(index)}%` }}
          >
            {option === 'default' ? defaultMinutes : option}
            <small>{option === 'default' ? 'Default' : 'min'}</small>
          </span>
        ))}
        <i className={styles.puck} />
      </div>
    </div>
  );
}
