import { useEffect } from 'react';
import { useLook } from './useLook';

/** As long as a logger waits before its button takes a second tap (SetLogger). */
export const WAIT_MS = 450;
/** The two halves of a double tap land closer together than this, in CSS pixels. */
export const REACH = 40;

const PRESSABLE = '[data-tap], a, button, input, select, textarea, label, summary, [role="button"]';

/**
 * What a tap there would press, or what is there: the shade round an open sheet takes a tap too.
 * `data-tap` says what is one thing to the finger: a slider with all its parts, or a button that is
 * drawn anew somewhere else on the page.
 */
function pressedAt(x: number, y: number): unknown {
  const top = document.elementFromPoint(x, y);
  const pressed = top?.closest(PRESSABLE) ?? top;
  return pressed?.getAttribute('data-tap') ?? pressed;
}

/**
 * A double tap presses one thing. What a tap does often moves the page under the finger that made
 * it: a rest gives way to Log, a card goes and the numbers come up, a sheet closes over Pause. So
 * once what was tapped is no longer where it was tapped, a press there counts for nothing until the
 * finger has left the spot alone for a moment. What stays takes every tap: an arrow tapped ten times
 * in a row counts ten. Nothing is laid on the page, so a swipe that starts there scrolls, as
 * anywhere.
 */
export function guardSecondTap(): () => void {
  /** The last press that counted, and when the finger was last at that spot. */
  let last = { what: null as unknown, x: 0, y: 0, at: -WAIT_MS };
  /** The press under way is a mouse's. */
  let mouse = false;
  /** ... or counts for nothing, however long the finger stays down. */
  let idle = false;

  const hear = (event: MouseEvent) => {
    const press = event.type === 'click';
    // No finger made a press of the keyboard's, or the app's own.
    if ((press && event.detail === 0) || !document.elementFromPoint) return;
    if (event.type === 'pointerdown') {
      mouse = (event as PointerEvent).pointerType === 'mouse';
      idle = false;
    }
    const { clientX: x, clientY: y, timeStamp: at } = event;
    // Which click is the second of a mouse's double one, the browser itself says.
    const second = mouse
      ? event.detail > 1
      : at - last.at < WAIT_MS && Math.hypot(x - last.x, y - last.y) <= REACH;
    if (idle || (second && pressedAt(last.x, last.y) !== last.what)) {
      idle = true;
      last.at = at;
      event.preventDefault();
      event.stopImmediatePropagation();
    } else if (press) last = { what: pressedAt(x, y), x, y, at };
  };

  // First on the way down: what a press does has not been done yet, and what is let go of here
  // reaches nothing.
  const kinds = ['pointerdown', 'mousedown', 'click'] as const;
  for (const kind of kinds) window.addEventListener(kind, hear, true);
  return () => {
    for (const kind of kinds) window.removeEventListener(kind, hear, true);
  };
}

/** Knurl only: Classic is as it always was (docs/reports/knurl-look.md). */
export function useSecondTapGuard(): void {
  const knurl = useLook() === 'knurl';
  useEffect(() => (knurl ? guardSecondTap() : undefined), [knurl]);
}
