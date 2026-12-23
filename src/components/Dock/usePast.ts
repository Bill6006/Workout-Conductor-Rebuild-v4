import { useEffect, useState } from 'react';

/** Its lower edge above this, an exercise is out of sight under the bar on top. */
const GONE = 130;
/**
 * It is back once this much of the screen is its own again. Well apart from the first: the rest
 * shrinks to a line in between, and the page's end, which moves with it, must not bring it back.
 */
const BACK = 450;

/**
 * Whether the page has been scrolled past an exercise, and what was docked with it is gone from the
 * bottom of the screen. Null: there is none.
 */
export function usePast(selector: string | null): boolean {
  const [past, setPast] = useState(false);
  useEffect(() => {
    if (selector === null) return undefined;
    const look = () => {
      const box = document.querySelector(selector)?.getBoundingClientRect();
      setPast((was) => Boolean(box?.height) && box!.bottom < (was ? BACK : GONE));
    };
    look();
    window.addEventListener('scroll', look, { passive: true });
    return () => window.removeEventListener('scroll', look);
  }, [selector]);
  return selector !== null && past;
}
