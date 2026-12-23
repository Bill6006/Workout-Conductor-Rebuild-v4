import { useLayoutEffect, useRef } from 'react';
import { settle } from './settle';

/**
 * The page takes no press for a moment (`settle`) each time `holds` changes, which names what a
 * press at the bottom of the page would land on: another set, a rest come, over or put away. So too
 * as it leaves with its page, unless a tab took the lifter away: the tabs stay where they are, and
 * the page they open takes its first tap at once.
 */
export function useSettle(holds: string): void {
  const held = useRef(holds);
  // Before the change is drawn: a second tap may already be on its way.
  useLayoutEffect(() => {
    if (held.current === holds) return;
    held.current = holds;
    settle();
  }, [holds]);
  useLayoutEffect(
    () => () => {
      if (!document.activeElement?.closest('nav')) settle();
    },
    [],
  );
}
