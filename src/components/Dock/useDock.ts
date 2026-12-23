import { useEffect, type RefObject } from 'react';

/** The height of everything that stands at the bottom of the page now, for its scroll padding. */
function leaveRoom(): void {
  let height = 0;
  for (const dock of document.querySelectorAll<HTMLElement>('[data-dock]')) {
    if (getComputedStyle(dock).position === 'sticky') height += dock.offsetHeight;
  }
  document.documentElement.style.setProperty('--k-docked', `${height}px`);
}

/**
 * Knurl keeps what the thumb needs at the bottom of a page while the page scrolls under it. The
 * page leaves that much room (`--k-docked`, src/styles/knurl.css), so what takes the focus, or is
 * scrolled to, is never left behind it. The element carries `data-dock`; whether it stands there
 * now is the styles' to say, so it is measured again after every render, and as it grows.
 */
export function useDock(dock: RefObject<HTMLElement | null>, on = true): void {
  useEffect(() => {
    if (on) leaveRoom();
  });
  useEffect(() => {
    if (!on || !dock.current) return undefined;
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(leaveRoom);
    watch?.observe(dock.current);
    return () => {
      watch?.disconnect();
      leaveRoom();
    };
  }, [dock, on]);
}
