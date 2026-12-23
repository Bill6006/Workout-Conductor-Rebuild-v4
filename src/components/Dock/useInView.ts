import { useEffect } from 'react';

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
