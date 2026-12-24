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

  it('moves nothing by itself: what the clock brought is shown with the next set', () => {
    const page = open(null);
    page(null, 1);
    top = OVER;
    vi.setSystemTime(Date.now() + 60_000);
    page('open for 4 hours', 1);
    expect(moved).not.toHaveBeenCalled();
    page('open for 4 hours', 2);
    expect(moved).toHaveBeenCalledTimes(1);
  });

  it('is shown again when it has gone and come back', () => {
    const page = open('rest longer');
    page(null, 1);
    top = OVER;
    page('rest longer', 2);
    expect(moved).toHaveBeenCalledTimes(1);
  });

  it('waits for what is not on the page yet', () => {
    const ends = new Date(Date.now() + 90_000).toISOString();
    function Late({ there, sets }: { there: boolean; sets: number }) {
      useShownAtTop('[data-card]', 'rest longer', sets, ends);
      return there ? <p data-card /> : null;
    }
    const { rerender } = render(<Late there={false} sets={0} />);
    top = OVER;
    rerender(<Late there={false} sets={1} />);
    expect(moved).not.toHaveBeenCalled();
    rerender(<Late there sets={2} />);
    expect(moved).toHaveBeenCalledTimes(1);
  });
});

/** docs/reports/knurl-look.md: the next set's numbers, where something came in over them. */
describe('the numbers, as a rest is ended', () => {
  const moved = vi.fn();
  let bottom = 0;

  function Page({ ended, docked = true }: { ended: number; docked?: boolean }) {
    useInReach(ended);
    return (
      <>
        <div data-front="true">
          <div data-docked={docked} />
        </div>
        <nav aria-label="Primary" />
      </>
    );
  }

  beforeEach(() => {
    moved.mockClear();
    vi.stubGlobal('scrollBy', moved);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      return { top: 682, bottom: this.matches('nav') ? 754 : bottom } as DOMRect;
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('come back up by as much as they are under the tabs, each time', () => {
    bottom = 817;
    const { rerender } = render(<Page ended={0} />);
    expect(moved, 'as the page opens').not.toHaveBeenCalled();
    rerender(<Page ended={1} />);
    expect(moved.mock.calls).toEqual([[0, 135]]);
    rerender(<Page ended={1} />);
    expect(moved).toHaveBeenCalledTimes(1);
    rerender(<Page ended={2} />);
    expect(moved).toHaveBeenCalledTimes(2);
  });

  it('stay where they are when they are in reach, or part of the page', () => {
    bottom = 682;
    const { rerender } = render(<Page ended={1} />);
    bottom = 640;
    rerender(<Page ended={2} />);
    bottom = 1200;
    rerender(<Page ended={3} docked={false} />);
    expect(moved).not.toHaveBeenCalled();
  });
});
