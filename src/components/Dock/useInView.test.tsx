import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useInReach, useShownAtTop } from './useInView';

/**
 * docs/reports/knurl-look.md: what a set brings in at the top of the page is seen, however far the
 * page is scrolled. jsdom draws nothing, so each test says where the card is: the bar on top
 * reaches 97 down.
 */
describe('what comes in at the top of the page', () => {
  const IN_SIGHT = 109;
  const OVER = -300;
  let top = IN_SIGHT;
  const moved = vi.fn();

  interface Now {
    what: string | null;
    sets: number;
    /** How much of the rest is left, in seconds; undefined: none was begun. */
    rest?: number | undefined;
  }
  function Page({ what, sets, rest }: Now) {
    const ends = rest === undefined ? undefined : new Date(Date.now() + rest * 1000).toISOString();
    useShownAtTop('[data-card]', what, sets, ends);
    return what === null ? null : <p data-card>{what}</p>;
  }
  /** The page as it is opened, and how it goes on: a rest runs, unless told otherwise. */
  const open = (what: string | null) => {
    const { rerender } = render(<Page what={what} sets={0} />);
    return (what: string | null, sets: number, rest: number | null = 90) =>
      rerender(<Page what={what} sets={sets} rest={rest ?? undefined} />);
  };

  beforeEach(() => {
    top = IN_SIGHT;
    moved.mockClear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.stubGlobal('scrollTo', (x: number, y: number) => {
      moved(x, y);
      top = IN_SIGHT;
    });
    document.documentElement.style.setProperty('--k-strip', '97px');
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      return { top: this.matches('[data-card]') ? top : 0 } as DOMRect;
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.documentElement.style.removeProperty('--k-strip');
  });

  it('is shown once a set brings it in over what is read, and once only', () => {
    const page = open(null);
    top = OVER;
    page('rest longer', 1);
    expect(moved.mock.calls).toEqual([[0, 0]]);
    // It stays there unanswered: the page is the lifter's again.
    top = OVER;
    page('rest longer', 2);
    expect(moved).toHaveBeenCalledTimes(1);
    page('less weight', 3);
    expect(moved).toHaveBeenCalledTimes(2);
  });

  it('moves no page where it is in sight, then or later', () => {
    const page = open(null);
    page('rest longer', 1);
    top = OVER;
    page('rest longer', 2);
    expect(moved).not.toHaveBeenCalled();
  });

  it('counts what the bar on top covers as out of sight', () => {
    const page = open(null);
    top = 97;
    page('rest longer', 1);
    expect(moved).not.toHaveBeenCalled();
    top = 96;
    page('less weight', 2);
    expect(moved).toHaveBeenCalledTimes(1);
  });

  it('may come a moment after the set, as the plan follows it', () => {
    const page = open(null);
    page(null, 1);
    top = OVER;
    vi.setSystemTime(Date.now() + 4000);
    page('less weight', 1);
    expect(moved).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['none was begun', null],
    ['it is over', -1],
  ])('waits while no rest runs (%s): the next numbers are wanted at once', (_, rest) => {
    const page = open(null);
    top = OVER;
    page('less weight', 1, rest);
    expect(moved).not.toHaveBeenCalled();
    page('less weight', 2);
    expect(moved).toHaveBeenCalledTimes(1);
  });

  it('moves nothing for what the clock or another change brought in, then or later', () => {
    const page = open(null);
    page(null, 1);
    top = OVER;
    vi.setSystemTime(Date.now() + 60_000);
    page('rest longer', 1);
    page('rest longer', 2);
    expect(moved).not.toHaveBeenCalled();
  });

  it('moves nothing for what was there as the page opened', () => {
    top = OVER;
    const page = open('rest longer');
    page('rest longer', 1);
    expect(moved).not.toHaveBeenCalled();
  });

  it('is shown again when it has gone, and another set brings it back', () => {
    const page = open(null);
    top = OVER;
    page('rest longer', 1);
    page(null, 1);
    top = OVER;
    page('rest longer', 2);
    expect(moved).toHaveBeenCalledTimes(2);
  });
});

/** docs/reports/knurl-look.md: the next set's numbers, where something came in over them. */
describe('the numbers, as a rest is ended', () => {
  // The tabs reach a little over the place the dock stands in, 72 over the bottom.
  const TABS = 679;
  const STANDS = 682;
  const moved = vi.fn();
  const shown = vi.fn();
  let dock = STANDS;

  function Page({ ended, docked = true }: { ended: number; docked?: boolean }) {
    useInReach(ended);
    return (
      <>
        <div data-front="true">
          <div data-docked={docked} style={{ bottom: 72 }}>
            <div data-testid="set-logger" />
          </div>
        </div>
        <nav aria-label="Primary" />
      </>
    );
  }

  beforeEach(() => {
    moved.mockClear();
    shown.mockClear();
    vi.stubGlobal('scrollBy', moved);
    vi.stubGlobal('innerHeight', 754);
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: Element, where: unknown) {
        shown(this.getAttribute('data-testid'), where);
        return Promise.resolve();
      },
    });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      // The exercise's tools are the last 49 of the dock, under the numbers.
      const numbers = this.matches('[data-testid="set-logger"]');
      return { top: TABS, bottom: numbers ? dock - 49 : dock } as DOMRect;
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });

  it('come up from under the tabs, to where their dock stands, each time', () => {
    dock = STANDS + 135;
    const { rerender } = render(<Page ended={0} />);
    expect(moved, 'as the page opens').not.toHaveBeenCalled();
    rerender(<Page ended={1} />);
    expect(moved.mock.calls).toEqual([[0, 135]]);
    rerender(<Page ended={1} />);
    expect(moved).toHaveBeenCalledTimes(1);
    rerender(<Page ended={2} />);
    expect(moved).toHaveBeenCalledTimes(2);
  });

  it('stay where they are in reach, though the tools may be a little under the tabs', () => {
    dock = STANDS;
    const { rerender } = render(<Page ended={1} />);
    dock = STANDS + 12;
    rerender(<Page ended={2} />);
    dock = STANDS - 60;
    rerender(<Page ended={3} />);
    expect(moved).not.toHaveBeenCalled();
    expect(shown).not.toHaveBeenCalled();
  });

  it('come up by themselves where they are part of the page', () => {
    dock = 1200;
    const { rerender, unmount } = render(<Page ended={1} docked={false} />);
    expect(moved).not.toHaveBeenCalled();
    expect(shown.mock.calls).toEqual([['set-logger', { block: 'nearest' }]]);
    // What the browser gives back is not React's to call: the app stays as the next rest ends, and as
    // another page opens.
    rerender(<Page ended={2} docked={false} />);
    expect(shown).toHaveBeenCalledTimes(2);
    unmount();
  });
});
