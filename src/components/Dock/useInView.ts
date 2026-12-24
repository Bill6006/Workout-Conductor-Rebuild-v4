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
 * Shows what comes in at the top of the page, once for each `what` it is (null: nothing is there).
 * The page is often scrolled a little under the thumb, and the browser then keeps what is read in
 * its place, so what comes in over it would never be seen. The page moves only as the answer to the
 * lifter's own set, logged, corrected or taken back, and only while a rest runs: with none, as
 * between the two moves of a pair, the next numbers are wanted at once. What came in at any other
 * time is shown with the next set.
 *
 * `restEnds`: when the rest under way runs out, by the clock (undefined: there is none).
 */
export function useShownAtTop(
  selector: string,
  what: unknown,
  sets: unknown,
  restEnds: string | undefined,
): void {
  const shown = useRef<unknown>(null);
  const last = useRef({ sets, at: Number.NEGATIVE_INFINITY });
  // Before it is drawn, so nothing is seen to jump twice.
  useLayoutEffect(() => {
    const now = Date.now();
    if (last.current.sets !== sets) last.current = { sets, at: now };
    if (what === null) shown.current = null;
    if (what === shown.current) return;
    const top = document.querySelector(selector)?.getBoundingClientRect().top;
    if (top === undefined) return;
    if (top < underBar()) {
      const resting = restEnds !== undefined && now < Date.parse(restEnds);
      if (!resting || now - last.current.at > ANSWER_MS) return;
      window.scrollTo(0, 0);
    }
    shown.current = what;
  }, [selector, what, sets, restEnds]);
}

/**
 * Brings the numbers back into reach each time the lifter ends a rest: what came in at the top of
 * the page while it ran may have pushed them down under the tabs. Zero: no rest was ended yet.
 */
export function useInReach(ended: number): void {
  useLayoutEffect(() => {
    if (ended === 0) return;
    const numbers = document.querySelector('[data-front="true"] > [data-docked="true"]');
    const tabs = document.querySelector('nav[aria-label="Primary"]');
    if (!numbers || !tabs) return;
    const under = numbers.getBoundingClientRect().bottom - tabs.getBoundingClientRect().top;
    if (under > 0) window.scrollBy(0, under);
  }, [ended]);
}
