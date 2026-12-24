import { useEffect, useLayoutEffect, useRef } from 'react';
import { underBar } from './usePast';

/**
 * Brings what a tap opened elsewhere on the page into view, once each time `what` it is changes.
 * Null: nothing is open. Knurl's pages are longer under the thumb than Classic's, so what opened may
 * be a screen away from the finger that opened it.
 */
export function useInView(
  selector: string | null,
  what: unknown,
  block: ScrollLogicalPosition = 'nearest',
): void {
  useEffect(() => {
    if (selector === null) return;
    document.querySelector(selector)?.scrollIntoView?.({ block });
  }, [selector, what, block]);
}

/** How long after a set what comes in is its answer: a slow phone takes a while to plan again. */
const ANSWER_MS = 5000;

/**
 * Shows what one of the lifter's own sets brings in at the top of the page, once for each `what` it
 * is (null: nothing is there). The page is often scrolled a little under the thumb, and the browser
 * then keeps what is read in its place, so what comes in over it would never be seen. The page moves
 * only while a rest runs: with none, as between the two moves of a pair, the next numbers are wanted
 * at once, and it waits for the rest after them. What the clock or another change brings in moves
 * nothing, nor does what was there as the page opened.
 *
 * `restEnds`: when the rest under way runs out, by the clock (undefined: there is none).
 */
export function useShownAtTop(
  selector: string,
  what: string | null,
  sets: unknown,
  restEnds: string | undefined,
): void {
  const last = useRef({ what, sets, setAt: Number.NEGATIVE_INFINITY, due: false });
  // Before it is drawn, so nothing is seen to jump twice.
  useLayoutEffect(() => {
    const was = last.current;
    const now = Date.now();
    if (sets !== was.sets) {
      was.sets = sets;
      was.setAt = now;
    }
    if (what !== was.what) {
      was.what = what;
      was.due = what !== null && now - was.setAt <= ANSWER_MS;
    }
    if (!was.due || restEnds === undefined || now >= Date.parse(restEnds)) return;
    was.due = false;
    const top = document.querySelector(selector)?.getBoundingClientRect().top;
    if (top !== undefined && top < underBar()) window.scrollTo(0, 0);
  }, [selector, what, sets, restEnds]);
}

/**
 * Brings the numbers back into reach each time the lifter ends a rest, where they are under the tabs:
 * what came in at the top of the page while it ran pushed them down. Zero: no rest was ended yet.
 */
export function useInReach(ended: number): void {
  useLayoutEffect(() => {
    if (ended === 0) return;
    const numbers = document.querySelector('[data-front="true"] [data-testid="set-logger"]');
    const tabs = document.querySelector('nav[aria-label="Primary"]');
    if (!numbers || !tabs) return;
    if (numbers.getBoundingClientRect().bottom <= tabs.getBoundingClientRect().top) return;
    const dock = numbers.closest('[data-docked="true"]');
    if (dock) {
      // Docked, they come up to where the dock stands, with the tools under them.
      const stands = window.innerHeight - Number.parseFloat(getComputedStyle(dock).bottom);
      window.scrollBy(0, dock.getBoundingClientRect().bottom - stands);
    } else {
      // Not returned: newer browsers give a promise, which React would call as the clean-up.
      numbers.scrollIntoView?.({ block: 'nearest' });
    }
  }, [ended]);
}
