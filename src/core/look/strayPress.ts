import { useEffect } from 'react';
import { lookNow } from './look';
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
const named = (thing: Element): unknown => thing.getAttribute('data-tap') ?? thing;
function pressedAt(x: number, y: number): unknown {
  const top = document.elementFromPoint(x, y);
  const pressed = top?.closest(PRESSABLE) ?? top;
  return pressed && named(pressed);
}

/** What could be pressed just before the clock changed the page, and where; and when that was. */
interface Look {
  places: Map<unknown, DOMRect>;
  at: number;
}
/** One for each change a finger may still be late for: a rest's end is seen by two clocks, not at once. */
let looks: Look[] = [];
const late = ({ at }: Look, now: number) => now - at < WAIT_MS;

/** The clock is about to change the page by itself, maybe under a finger (`ByTheClock`). */
export function lookBefore(): void {
  if (lookNow() !== 'knurl' || !document.elementFromPoint) return;
  const places = new Map<unknown, DOMRect>();
  for (const thing of document.querySelectorAll(PRESSABLE)) {
    const place = thing.getBoundingClientRect();
    // What lies under something else, or off the screen, is not there to be pressed.
    if (pressedAt(place.left + place.width / 2, place.top + place.height / 2) === named(thing))
      places.set(named(thing), place);
  }
  const at = performance.now();
  looks = [...looks.filter((look) => late(look, at)), { places, at }];
}

/**
 * Where the clock has changed what a press lands on since: what the finger saw there, by its name
 * (`data-tap`), or null for what has none. Undefined where it still is what the finger saw, or where
 * nothing can be pressed, so that nothing is lost.
 */
function seenBefore({ places }: Look, x: number, y: number): string | null | undefined {
  const thing = document.elementFromPoint(x, y)?.closest(PRESSABLE);
  const there = [...places].flatMap(([what, place]) =>
    x >= place.left && x <= place.right && y >= place.top && y <= place.bottom ? [what] : [],
  );
  if (thing && there.includes(named(thing))) return undefined;
  const moved = there.find((what) => typeof what === 'string');
  return moved ?? (thing ? null : undefined);
}

/**
 * A press lands on what its finger saw, or counts for nothing.
 *
 * - A double tap presses one thing. What a tap does often moves the page under the finger that made
 *   it: a rest gives way to Log, a card goes and the numbers come up, a sheet closes over Pause. So
 *   once what was tapped is no longer where it was tapped, the second tap presses nothing there. What
 *   stays takes every tap: an arrow tapped ten times in a row counts ten. And so does a button that
 *   has only moved (`data-tap`), where it is now; once it is gone for good, the finger may tap on as
 *   long as it likes.
 * - What the clock has just changed by itself is not what the finger set out for: for as long, a
 *   press counts only on what could be pressed in that place before (`lookBefore`), and a button that
 *   has only moved has it where it is now.
 *
 * Nothing is laid on the page, so a swipe scrolls it as ever.
 */
export function guardStrayPress(): () => void {
  /** The last press that counted. */
  let last = { what: null as unknown, x: 0, y: 0, at: -WAIT_MS };
  /** The press under way is a mouse's. */
  let mouse = false;
  /** ... or lands on what its finger did not see, however long it stays down; and what it did see. */
  let stray: { saw: unknown } | null = null;

  const hear = (event: MouseEvent) => {
    const press = event.type === 'click';
    // No finger made a press of the keyboard's, or the app's own.
    if ((press && event.detail === 0) || !document.elementFromPoint) return;
    if (event.type === 'pointerdown') {
      mouse = (event as PointerEvent).pointerType === 'mouse';
      stray = null;
    }
    const { clientX: x, clientY: y, timeStamp: at } = event;
    // Which click is the second of a mouse's double one, the browser itself says.
    const second = mouse
      ? event.detail > 1
      : at - last.at < WAIT_MS && Math.hypot(x - last.x, y - last.y) <= REACH;
    if (second && pressedAt(last.x, last.y) !== last.what) stray ??= { saw: last.what };
    for (const look of looks) {
      const saw = late(look, at) ? seenBefore(look, x, y) : undefined;
      if (saw !== undefined) stray ??= { saw };
    }
    if (stray) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!press || typeof stray.saw !== 'string') return;
      document.querySelector<HTMLElement>(`[data-tap="${stray.saw}"]`)?.click();
      last = { what: stray.saw, x, y, at };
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
export function useStrayPressGuard(): void {
  const knurl = useLook() === 'knurl';
  useEffect(() => (knurl ? guardStrayPress() : undefined), [knurl]);
}
