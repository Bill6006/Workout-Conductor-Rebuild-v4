import { useEffect } from 'react';
import { useLook } from './useLook';

/** As long as a logger waits before its button takes a second tap (SetLogger). */
export const WAIT_MS = 450;
/** The two halves of a double tap land closer together than this, in CSS pixels. */
export const REACH = 40;

const PRESSABLE = 'a, button, input, select, textarea, label, summary, [role="button"]';

/**
 * What a tap there would press, or what is there: the shade round an open sheet takes a tap too. A
 * button drawn again somewhere else on the page is still the same one where both carry the same
 * `data-tap`.
 */
function pressedAt(x: number, y: number): unknown {
  const top = document
    .elementsFromPoint(x, y)
    .find((element) => !element.matches('[data-second-tap]'));
  const pressed = top?.closest(PRESSABLE) ?? top;
  return pressed?.getAttribute('data-tap') ?? pressed;
}

/** Lies over a spot, clear, until the finger has left it alone for a moment. */
function layPatch(x: number, y: number): void {
  const patch = document.createElement('div');
  patch.dataset.secondTap = '';
  patch.setAttribute('aria-hidden', 'true');
  patch.style.cssText = `position:fixed;z-index:90;left:${x - REACH}px;top:${y - REACH}px;width:${2 * REACH}px;height:${2 * REACH}px`;
  let goes = 0;
  const wait = () => {
    window.clearTimeout(goes);
    goes = window.setTimeout(() => patch.remove(), WAIT_MS);
  };
  patch.addEventListener('pointerdown', wait);
  // A number being typed keeps the focus, and the keyboard.
  patch.addEventListener('mousedown', (event) => event.preventDefault());
  document.body.append(patch);
  wait();
}

/**
 * A double tap presses one thing. What a tap does often moves the page under the finger that made
 * it: a rest gives way to Log, a card goes and the numbers come up, a sheet closes over Pause. The
 * second half of a double tap would press what came there, so once what was tapped is no longer
 * under the finger, a clear patch is. What stays where it was takes every tap: an arrow tapped ten
 * times in a row counts ten. The patch is there to be hit, so a test that taps what is under it
 * waits, as a person would.
 *
 * A mouse needs no patch: the browser itself says which click is the second of a double one.
 */
export function guardSecondTap(): () => void {
  let stop = () => {};
  /** What the first click of a mouse's double click pressed. */
  let clicked: unknown = null;
  const tapped = (event: PointerEvent) => {
    // No finger made a press of the keyboard's, or the app's own.
    if (event.detail === 0 || !document.elementsFromPoint) return;
    stop();
    const { clientX: x, clientY: y } = event;
    // First on the way down, so nothing the tap does has been done yet.
    const before = pressedAt(x, y);
    if (event.pointerType === 'mouse') {
      if (event.detail === 1) clicked = before;
      else if (before !== clicked) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      return;
    }
    const until = performance.now() + WAIT_MS;
    let frame = 0;
    const check = () => {
      if (pressedAt(x, y) !== before) {
        stop();
        layPatch(x, y);
      } else if (performance.now() >= until) stop();
    };
    const watch = () => {
      frame = requestAnimationFrame(watch);
      check();
    };
    frame = requestAnimationFrame(watch);
    // The second tap may come before the next frame does.
    window.addEventListener('pointerdown', check, true);
    stop = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointerdown', check, true);
      stop = () => {};
    };
  };
  window.addEventListener('click', tapped, true);
  return () => {
    stop();
    window.removeEventListener('click', tapped, true);
  };
}

/** Knurl only: Classic is as it always was (docs/reports/knurl-look.md). */
export function useSecondTapGuard(): void {
  const knurl = useLook() === 'knurl';
  useEffect(() => (knurl ? guardSecondTap() : undefined), [knurl]);
}
