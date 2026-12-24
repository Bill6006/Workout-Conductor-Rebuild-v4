import { useLayoutEffect, useState } from 'react';

/** Scrolled back, the exercise is in front again once it reaches this far down the screen. */
const BACK = 450;

export interface Past {
  /** The numbers, or the rest's line in them, are out of sight over the top. */
  past: boolean;
  /**
   * The rest's line stands by itself, for the numbers stand higher up than the bottom: a place for it
   * among them would push down what is under them.
   */
  apart: boolean;
  /** The height of its place in them, once it has one: kept while the line stands elsewhere. */
  room: number;
  /** The large rest is at the end of the page, under what is read: its going would drop the page. */
  stays: boolean;
}

const HERE: Past = { past: false, apart: false, room: 0, stays: false };
const PAST: Past = { ...HERE, past: true };
const APART: Past = { ...HERE, apart: true };
const STAYS: Past = { ...HERE, stays: true };

/** How far down the bar on top reaches (`useStrip`); what is above that is out of sight. */
export const underBar = (): number =>
  Number.parseFloat(document.documentElement.style.getPropertyValue('--k-strip')) || 0;

/** How much of the page is still to come under the screen. */
const below = () => document.documentElement.scrollHeight - window.innerHeight - window.scrollY;

function look(was: Past, scrolled: boolean): Past {
  const dock = document.querySelector('[data-front="true"] > [data-docked]');
  const edge = dock?.getBoundingClientRect();
  const large = document.querySelector<HTMLElement>('[data-form="large"]');
  const atEnd = large !== null && below() < large.offsetHeight && window.scrollY > 0;
  if (!dock || !edge?.height) return atEnd ? STAYS : HERE;
  // The rest's line goes with the numbers from the bottom of the screen on, as long as its place in
  // them is in sight. The place keeps its height, so nothing moves as the line goes and comes.
  const place = dock.querySelector('[data-rest-line]')?.getBoundingClientRect();
  if (place && was.room > 0) return { ...HERE, past: place.top < underBar(), room: was.room };
  if (place) {
    const line = document.querySelector<HTMLElement>('[data-form="in-dock"], [data-form="line"]');
    const room = line?.offsetHeight ?? 0;
    const tabs = document.querySelector('nav[aria-label="Primary"]')?.getBoundingClientRect();
    const atBottom = edge.bottom - place.height + room >= (tabs?.top ?? 0) - 1;
    return atBottom ? { ...HERE, room } : APART;
  }
  if (was.past) return edge.bottom < BACK ? PAST : HERE;
  // The large rest gives way to a finger that scrolls, not by itself; and only where the page goes on
  // for longer than it gives up, or the text would jump.
  if (large && !scrolled) return was.stays ? STAYS : HERE;
  if (atEnd) return was.stays || edge.bottom <= large.getBoundingClientRect().top ? STAYS : HERE;
  return edge.bottom < underBar() ? PAST : HERE;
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
 * Where the page stands as it is scrolled, for the rest (`bottomOf`): its clock is always on the
 * screen, leaves the page room to be read, and moves nothing on it by itself. Seen as the page
 * scrolls, and as what is on it changes, before that is drawn.
 */
export function usePast(on: boolean, page: OnThePage): Past {
  const { session, now, editing, viewing, panels, tall } = page;
  const [past, setPast] = useState(HERE);
  useLayoutEffect(() => {
    if (!on) return undefined;
    const see = (scrolled: boolean) =>
      setPast((was) => {
        const is = look(was, scrolled);
        const same = (Object.keys(is) as (keyof Past)[]).every((key) => is[key] === was[key]);
        return same ? was : is;
      });
    const onScroll = () => see(true);
    see(false);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
    // What it saw may put the line's place among the numbers: whether they are where it belongs is
    // seen before that is drawn, too.
  }, [on, session, now, editing, viewing, panels, tall, past]);
  return on ? past : HERE;
}
