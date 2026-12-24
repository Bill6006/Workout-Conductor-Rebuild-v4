import { useLayoutEffect, useRef } from 'react';
import { ByTheClock } from '../../core/look/ByTheClock';
import { useLook } from '../../core/look/useLook';
import type { RestState } from '../../core/state/session';
import { useTicker } from '../../core/time/useTicker';
import { useDock } from '../Dock/useDock';
import styles from './RestTimer.module.css';

interface RestTimerProps {
  rest: RestState;
  paused: boolean;
  onAdjust: (deltaSeconds: number) => void;
  onSkip: () => void;
  /**
   * How Knurl draws it (`bottomOf`): large at the bottom of the screen, or one line, there by itself
   * or in the dock of the numbers. Classic has one form.
   */
  form?: 'large' | 'line' | 'in-dock';
}

function format(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
}

/** Which of its buttons had the focus as a timer made way for the next, for that one to take. */
let held: number | null = null;

/**
 * Knurl moves the rest into the numbers' dock once it is over, and back: another timer in the page.
 * The focus goes along, so what the keyboard would have pressed is still what it presses. `without`:
 * the one line of a rest that is over has no −15 s to keep it on, and Continue takes it.
 */
function useKeptFocus(timer: { readonly current: HTMLElement | null }, without: boolean): void {
  useLayoutEffect(() => {
    const buttons = [...(timer.current?.querySelectorAll('button') ?? [])];
    if (held !== null) buttons[without ? Math.max(held, 1) : held]?.focus({ preventScroll: true });
    held = null;
    return () => {
      const at = buttons.findIndex((button) => button === document.activeElement);
      if (at < 0) return;
      held = at;
      // Put away, not moved: nobody takes it.
      queueMicrotask(() => {
        held = null;
      });
    };
  }, [timer, without]);
}

/**
 * Rest timer driven by an absolute end time, so it keeps counting across
 * screen changes and backgrounding and freezes exactly while the workout is
 * paused. Completion is a visible state change; the sounds, the buzzes beside
 * them (one switch for both, Maintenance 29) and the background notification are
 * the app-wide alerts' job (`core/alerts/useWorkoutAlerts`), so they work from any
 * tab.
 */
export function RestTimer({ rest, paused, onAdjust, onSkip, form = 'large' }: RestTimerProps) {
  const knurl = useLook() === 'knurl';
  const docked = knurl && form !== 'in-dock';
  const timer = useRef<HTMLDivElement>(null);
  useDock(timer, docked);
  const now = useTicker(500, !paused);
  const remaining =
    rest.pausedRemaining !== null && paused
      ? rest.pausedRemaining
      : (Date.parse(rest.endsAt) - now) / 1000;
  const done = remaining <= 0;
  // Knurl's one line of a rest that is over shows no −15 s.
  const without = knurl && done && form !== 'large';
  useKeptFocus(timer, without);
  const fraction = rest.seconds > 0 ? Math.min(1, Math.max(0, 1 - remaining / rest.seconds)) : 1;

  // `data-tap`: tapped again and again, though the rest is drawn anew in between, +15 s adds as often,
  // and −15 s presses nothing else once the rest is over (`guardStrayPress`).
  const longer = (
    <button
      type="button"
      className={styles.adjust}
      onClick={() => onAdjust(15)}
      data-tap={knurl ? 'rest-longer' : undefined}
    >
      +15 s
    </button>
  );
  const skip = (
    <button
      type="button"
      className={`${styles.adjust} ${styles.skip}`}
      onClick={onSkip}
      data-testid="skip-rest"
    >
      {done ? 'Continue' : 'Skip'}
    </button>
  );

  return (
    <div
      ref={timer}
      className={styles.timer}
      role="timer"
      aria-live="polite"
      aria-label={done ? 'Rest done' : `Rest, ${format(remaining)} left`}
      data-testid="rest-timer"
      data-done={done ? 'true' : 'false'}
      data-form={knurl ? form : undefined}
      data-docked={docked || undefined}
    >
      <ByTheClock over={done} ends={rest.endsAt} />
      <div
        className={styles.ring}
        style={{ ['--fraction' as string]: fraction }}
        aria-hidden="true"
      >
        <span className={styles.clock}>{done ? 'Go' : format(remaining)}</span>
      </div>
      <div className={styles.body}>
        <span className={styles.title}>
          {done ? 'Rest done' : paused ? 'Rest paused' : 'Resting'}
          <span className={styles.programmed}> · {format(rest.seconds)} planned</span>
        </span>
        <span className={styles.next}>{rest.nextLabel}</span>
        <div className={styles.controls}>
          <button
            type="button"
            className={styles.adjust}
            onClick={() => onAdjust(-15)}
            data-tap={knurl && !without ? 'rest-shorter' : undefined}
          >
            −15 s
          </button>
          {knurl ? skip : longer}
          {knurl ? longer : skip}
        </div>
      </div>
    </div>
  );
}
