import { useEffect, type RefObject } from 'react';

function say(name: string, height: number): void {
  const room = `${height}px`;
  const page = document.documentElement.style;
  if (page.getPropertyValue(name) !== room) page.setProperty(name, room);
}

/** The height of what stands at the bottom of the page now, for what is behind it. */
function leaveRoom(): void {
  say('--k-docked', document.querySelector<HTMLElement>('[data-docked="true"]')?.offsetHeight ?? 0);
}

/** Tells `onSize` now, and each time the element grows or shrinks. */
function useSize(element: RefObject<HTMLElement | null>, on: boolean, onSize: () => void): void {
  useEffect(() => {
    if (!on || !element.current) return undefined;
    onSize();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(onSize);
    watch.observe(element.current);
    return () => watch.disconnect();
  }, [element, on, onSize]);
}

/**
 * Knurl keeps what the thumb needs at the bottom of a page while the page scrolls under it. The
 * element carries `data-docked="true"` while it stands there. What is behind it asks for that much
 * room (`--k-docked`, src/styles/knurl.css), so what takes the focus, or is scrolled to, is never
 * left there.
 */
export function useDock(dock: RefObject<HTMLElement | null>, docked: boolean): void {
  useSize(dock, docked, leaveRoom);
  useEffect(() => {
    if (!docked) return undefined;
    leaveRoom();
    return leaveRoom;
  }, [docked]);
}

/**
 * The bar that stays on top of a page in Knurl: what is scrolled to clears it, however tall large
 * text makes it (`--k-strip`). On a screen too short for it, its styles let it go with the page.
 */
export function useStrip(strip: RefObject<HTMLElement | null>, on = true): void {
  useEffect(() => {
    if (!on || !strip.current) return undefined;
    const element = strip.current;
    const measure = () =>
      say('--k-strip', getComputedStyle(element).position === 'sticky' ? element.offsetHeight : 0);
    // As a phone is turned, its browser holds on to what is at the top edge: to this bar, which lets
    // go on a short screen, and would take the page to its top. The page keeps its place instead.
    let { innerWidth: width, scrollY: at } = window;
    const scrolled = () => {
      if (window.innerWidth === width) at = window.scrollY;
    };
    const resized = () => {
      measure();
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      window.scrollTo(0, at);
    };
    measure();
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    watch?.observe(element);
    window.addEventListener('resize', resized);
    window.addEventListener('scroll', scrolled, { passive: true });
    return () => {
      watch?.disconnect();
      window.removeEventListener('resize', resized);
      window.removeEventListener('scroll', scrolled);
      document.documentElement.style.removeProperty('--k-strip');
    };
  }, [strip, on]);
}
