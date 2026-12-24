import { useLayoutEffect, useState } from 'react';

/** Scrolled back, the exercise is in front again once it reaches this far down the screen. */
const BACK = 450;

export interface Past {
  past: boolean;
  /** The height its place in the numbers' dock keeps while the rest's line stands elsewhere. */
  room: number;
  /** The large rest is at the end of the page, under what is read: its going would drop the page. */
  stays: boolean;
}

const HERE: Past = { past: false, room: 0, stays: false };
const STAYS: Past = { ...HERE, stays: true };

/** How far down the bar on top reaches (`useStrip`); what is above that is out of sight. */
const underBar = () =>
  Number.parseFloat(document.documentElement.style.getPropertyValue('--k-strip')) || 0;

/** How much of the page is still to come under the screen. */
const below = () => document.documentElement.scrollHeight - window.innerHeight - window.scrollY;

function look(was: Past): Past {
  const dock = document.querySelector('[data-front="true"] > [data-docked]');
  const edge = dock?.getBoundingClientRect();
  // The large rest shrinks only where the page goes on for longer than it gives up: at the end of
  // it the text would jump under the finger.
  const large = document.querySelector<HTMLElement>('[data-form="large"]');
  const atEnd = large !== null && below() < large.offsetHeight && window.scrollY > 0;
  if (!dock || !edge?.height) return atEnd ? STAYS : HERE;
  // The rest's line has a place in the numbers' dock: it stands there as long as that is in sight.
  // The place keeps its height, so nothing moves as the line goes and comes.
  const line = dock.querySelector('[data-rest-line]')?.getBoundingClientRect();
  if (line) {
    if (line.top >= underBar()) return HERE;
    if (was.room > 0) return was;
    const rest = document.querySelector<HTMLElement>('[data-form="in-dock"], [data-form="line"]');
    return { ...HERE, past: true, room: rest?.offsetHeight ?? 0 };
  }
  if (was.past) return edge.bottom < BACK ? was : HERE;
  // Numbers that show from behind it come to the bottom all the same: they are what is next.
  if (atEnd) return was.stays || edge.bottom <= large.getBoundingClientRect().top ? STAYS : HERE;
  return edge.bottom < underBar() ? { ...HERE, past: true } : HERE;
}

/** What moves the numbers, or brings the rest's line to them, where nobody scrolls. */
interface OnThePage {
  session: unknown;
  now: number;
  editing: unknown;
  viewing: unknown;
  panels: unknown;
  tall: boolean;
}

/**
 * Whether the page has been scrolled past the exercise in front, its numbers with it, so that the
 * rest is one line at the bottom by itself (`bottomOf`): its clock is always on the screen, and
 * leaves the page room to be read. Seen as the page scrolls, and as what is on it changes, before
 * that is drawn.
 */
export function usePast(on: boolean, page: OnThePage): Past {
  const { session, now, editing, viewing, panels, tall } = page;
  const [past, setPast] = useState(HERE);
  useLayoutEffect(() => {
    if (!on) return undefined;
    const see = () => setPast(look);
    see();
    window.addEventListener('scroll', see, { passive: true });
    // A list that is opened makes the page longer; it says so to whoever listens on the way down.
    document.addEventListener('toggle', see, true);
    return () => {
      window.removeEventListener('scroll', see);
      document.removeEventListener('toggle', see, true);
    };
  }, [on, session, now, editing, viewing, panels, tall]);
  return on ? past : HERE;
}
