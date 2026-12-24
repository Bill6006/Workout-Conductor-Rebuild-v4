import { useLayoutEffect, useRef } from 'react';
import { settle } from './settle';

/**
 * What the clock puts at the bottom by itself may come up under a finger already on its way: the
 * numbers as a rest runs out, Start again as a hold does. What stands there takes no press for a
 * moment then (`settle`). `ranOut` names what has run out, and `stands` what a press would land on:
 * one without the other is no change under the finger. What a tap puts there is the second tap's
 * matter (src/core/look/secondTap.ts).
 */
export function useSettle(ranOut: string, stands: string): void {
  const was = useRef({ ranOut, stands });
  // Before the change is drawn.
  useLayoutEffect(() => {
    const before = was.current;
    was.current = { ranOut, stands };
    if (ranOut !== '' && ranOut !== before.ranOut && stands !== before.stands) settle();
  }, [ranOut, stands]);
}
