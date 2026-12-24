import { useLayoutEffect, useRef } from 'react';
import { settle } from './settle';

export interface RunningRest {
  /** When it ends; null: there is none. */
  ends: string | null;
  over: boolean;
  /** How it stands (`bottomOf`): where that stays the same, so does what is under the finger. */
  form: string | null;
}

const docked = () =>
  [...document.querySelectorAll('[data-docked="true"]')].map((dock) =>
    dock.getBoundingClientRect(),
  );

/**
 * A rest that runs out gives its place to the numbers, or to the page behind it, maybe under a
 * finger already on its way to Skip. Where it stood, and what is docked now, take no press for a
 * moment then (`settle`). A tap that ends a rest is the finger's own doing: what comes under it is
 * the second tap's matter (src/core/look/secondTap.ts).
 */
export function useSettle(rest: RunningRest): void {
  const was = useRef<{ rest: RunningRest; places: DOMRect[] }>({ rest, places: [] });
  // Before the change is drawn. The clock draws the page each second, so what stood is known.
  useLayoutEffect(() => {
    const before = was.current;
    const places = docked();
    was.current = { rest, places };
    const ranOut = rest.over && !before.rest.over && rest.ends === before.rest.ends;
    if (ranOut && rest.form !== before.rest.form) settle([...before.places, ...places]);
  });
}
