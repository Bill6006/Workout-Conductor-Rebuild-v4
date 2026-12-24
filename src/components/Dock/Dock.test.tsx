import { act, render, screen } from '@testing-library/react';
import { useRef, type CSSProperties } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyLook } from '../../core/look/look';
import type { RestState } from '../../core/state/session';
import { RestTimer } from '../RestTimer/RestTimer';
import { ScreenHeader } from '../Screen/Screen';
import { Dock, Settle } from './Dock';
import { SETTLE_MS } from './settle';
import { useStrip } from './useDock';

/** Each part stands as tall as this says. */
const TALL: Record<string, number> = {
  start: 94,
  logger: 430,
  taller: 640,
  strip: 126,
  header: 72,
};
const REST = 66;
/** What watches their size; jsdom has nothing of the kind. */
const watching = new Map<Element, () => void>();
class Watch {
  private element: Element | null = null;
  private readonly told: () => void;
  constructor(told: () => void) {
    this.told = told;
  }
  observe(element: Element) {
    this.element = element;
    watching.set(element, this.told);
  }
  disconnect() {
    if (this.element) watching.delete(this.element);
  }
}
const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
const page = document.documentElement;
const room = (name = '--k-docked') => page.style.getPropertyValue(name);
const settling = () => document.querySelector('[data-settling]') !== null;

const rest: RestState = {
  entryId: 'e1',
  setIndex: 0,
  seconds: 60,
  startedAt: '2026-09-02T12:00:00.000Z',
  endsAt: '2026-09-02T12:01:00.000Z',
  pausedRemaining: null,
  nextLabel: 'Next: Bench Press · set 2 of 4',
};
const timer = (form?: 'large' | 'line' | 'in-dock') => (
  <RestTimer rest={rest} paused={false} onAdjust={() => {}} onSkip={() => {}} form={form} />
);
const dock = (what: 'start' | 'logger' | 'taller', docked = true) => (
  <Dock className={what} docked={docked}>
    {what}
  </Dock>
);

beforeEach(() => {
  applyLook({ look: 'knurl' });
  vi.stubGlobal('ResizeObserver', Watch);
  page.removeAttribute('style');
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return TALL[this.className] ?? REST;
    },
  });
});
afterEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', own);
  vi.unstubAllGlobals();
});

describe('what Knurl keeps at the bottom of a page', () => {
  it('has the page leave its height free while it stands there, and none once it is gone', () => {
    const view = render(dock('start'));
    const start = screen.getByText('start');
    expect(start).toHaveAttribute('data-docked', 'true');
    expect(room()).toBe('94px');
    view.unmount();
    expect(room()).toBe('0px');
    expect(watching.size).toBe(0);
  });

  it('leaves more as it grows, a longer line or larger text in it', () => {
    const view = render(dock('logger'));
    const numbers = screen.getByText('logger');
    expect(room()).toBe('430px');
    view.rerender(dock('taller'));
    watching.get(numbers)!();
    expect(room()).toBe('640px');
  });

  it('takes no room while it is part of the page', () => {
    const view = render(dock('logger'));
    view.rerender(dock('logger', false));
    expect(screen.getByText('logger')).toHaveAttribute('data-docked', 'false');
    expect(room()).toBe('0px');
  });

  it('counts a rest that stands there by itself, and not one in the numbers’ dock', () => {
    for (const form of ['large', 'line'] as const) {
      const view = render(timer(form));
      expect(screen.getByTestId('rest-timer')).toHaveAttribute('data-docked', 'true');
      expect(room(), form).toBe(`${REST}px`);
      view.unmount();
      expect(room(), form).toBe('0px');
    }
    render(
      <Dock className="logger">
        <b>numbers</b>
        {timer('in-dock')}
      </Dock>,
    );
    expect(screen.getByTestId('rest-timer')).not.toHaveAttribute('data-docked');
    expect(room()).toBe('430px');
  });

  it('has one +15 s for a finger that taps on, wherever the rest stands', () => {
    for (const form of ['large', 'line', 'in-dock'] as const) {
      const view = render(timer(form));
      const [more] = screen.getAllByRole('button', { name: '+15 s' });
      expect(more, form).toHaveAttribute('data-tap', 'rest-longer');
      expect(view.container.querySelectorAll('[data-tap]'), form).toHaveLength(1);
      view.unmount();
    }
  });

  it('leaves the page alone in Classic', () => {
    applyLook({ look: 'classic' });
    render(
      <>
        <ScreenHeader title="Plan" />
        {timer('line')}
      </>,
    );
    const shown = screen.getByTestId('rest-timer');
    expect(shown).not.toHaveAttribute('data-docked');
    expect(shown).not.toHaveAttribute('data-form');
    expect(shown.querySelector('[data-tap]')).toBeNull();
    expect(page.getAttribute('style') ?? '').toBe('');
    expect(settling()).toBe(false);
  });
});

/**
 * The clock puts things at the bottom by itself, maybe under a finger on its way to what was there:
 * Log where Skip was as a rest runs out, or a logged set's Undo that the rest had lain over. That
 * press is nobody's.
 */
describe('a press just after the clock has changed what is docked', () => {
  /** Where the dock on the page stands. */
  let stands = new DOMRect(0, 472, 412, 295);
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => stands);
  });
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const rest = (over: boolean, form: string, ends = '12:02:30') => (
    <>
      <Settle ends={ends} over={over} form={form} />
      <i data-docked="true" />
    </>
  );
  const sheets = () =>
    [...document.querySelectorAll<HTMLElement>('[data-settling]')].map((sheet) =>
      [sheet.style.position, sheet.style.top, sheet.style.height, sheet.ariaHidden].join(' '),
    );

  it('waits where the rest stood and on what is docked now, until the finger has seen it', () => {
    const view = render(rest(false, 'large'));
    expect(sheets(), 'a page just opened').toEqual([]);
    // Scrolled up, the numbers are not at the bottom: the page behind the rest is what comes up.
    stands = new DOMRect(0, 711, 412, 56);
    view.rerender(rest(true, 'line'));
    expect(sheets()).toEqual(['fixed 472px 295px true', 'fixed 711px 56px true']);
    // Over what is docked (12 at most), and under an open sheet (40).
    const { zIndex } = document.querySelector<HTMLElement>('[data-settling]')!.style;
    expect(Number(zIndex)).toBeGreaterThan(12);
    expect(Number(zIndex)).toBeLessThan(40);
    wait(SETTLE_MS - 1);
    expect(sheets()).toHaveLength(2);
    wait(1);
    expect(sheets()).toEqual([]);
    expect(SETTLE_MS).toBeGreaterThanOrEqual(400);
    expect(SETTLE_MS).toBeLessThanOrEqual(450);
  });

  it('counts where the clock changed nothing under the finger, or a finger did it', () => {
    const view = render(rest(false, 'in-dock'));
    view.rerender(rest(true, 'in-dock'));
    expect(sheets(), 'over, in the same line').toEqual([]);
    view.rerender(rest(true, 'line'));
    expect(sheets(), 'scrolled on, already over').toEqual([]);
    view.rerender(rest(false, 'large', '12:05:00'));
    view.rerender(rest(true, 'in-dock', '12:04:45'));
    expect(sheets(), '15 s taken off by a tap').toEqual([]);
  });

  it('has nothing to lie over where nothing is drawn', () => {
    stands = new DOMRect(0, 0, 0, 0);
    const view = render(rest(false, 'large'));
    view.rerender(rest(true, 'line'));
    expect(sheets()).toEqual([]);
  });
});

/** The rest moves into the numbers' dock once it is over: another timer, elsewhere in the page. */
describe('the focus, as the rest moves', () => {
  const over: RestState = { ...rest, endsAt: '2026-09-02T12:00:00.000Z' };
  const moving = (place: 'page' | 'dock' | 'gone') => {
    const one = (form: 'large' | 'in-dock') => (
      <RestTimer
        rest={form === 'large' ? rest : over}
        paused={false}
        onAdjust={() => {}}
        onSkip={() => {}}
        form={form}
      />
    );
    return (
      <>
        <Dock>{place === 'dock' ? one('in-dock') : null}</Dock>
        {place === 'page' ? one('large') : null}
      </>
    );
  };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-09-02T12:00:30.000Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    [/^Skip$/, /^Continue$/],
    [/15 s$/, /15 s$/],
  ])('stays on %s', (before, after) => {
    const view = render(moving('page'));
    screen.getAllByRole('button', { name: before }).at(-1)!.focus();
    view.rerender(moving('dock'));
    expect(screen.getAllByRole('button', { name: after }).at(-1)).toHaveFocus();
    view.rerender(moving('page'));
    expect(screen.getAllByRole('button', { name: before }).at(-1)).toHaveFocus();
  });

  it('goes from −15 s, which the line of a rest that is over has not, to Continue', () => {
    const view = render(moving('page'));
    screen.getByRole('button', { name: '−15 s' }).focus();
    view.rerender(moving('dock'));
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveFocus();
    view.unmount();
    // The same timer, its line at the bottom by itself, running and then over.
    const line = (which: RestState) => (
      <RestTimer rest={which} paused={false} onAdjust={() => {}} onSkip={() => {}} form="line" />
    );
    const alone = render(line(rest));
    screen.getByRole('button', { name: '−15 s' }).focus();
    alone.rerender(line(over));
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveFocus();
  });

  it('is left alone where it was elsewhere, and once the rest is put away', async () => {
    const view = render(moving('page'));
    view.rerender(moving('dock'));
    expect(document.body).toHaveFocus();
    screen.getByRole('button', { name: 'Continue' }).focus();
    view.rerender(moving('gone'));
    await act(async () => {});
    view.rerender(moving('page'));
    expect(document.body).toHaveFocus();
  });
});

describe('the bar on top of a page', () => {
  function Strip({ position }: { position: CSSProperties['position'] }) {
    const strip = useRef<HTMLDivElement>(null);
    useStrip(strip);
    return <div ref={strip} className="strip" style={{ position }} />;
  }

  it('says how tall it is while it stays there, for what is scrolled to', () => {
    const view = render(<Strip position="sticky" />);
    expect(room('--k-strip')).toBe('126px');
    view.unmount();
    expect(room('--k-strip')).toBe('');
  });

  it('is measured again as the screen turns, and is none where it goes with the page', () => {
    const view = render(<Strip position="sticky" />);
    view.rerender(<Strip position="relative" />);
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(room('--k-strip')).toBe('0px');
  });

  /** Turned, a phone's browser would follow the bar to the page's top before it says so. */
  it('leaves the page where it was as the phone is turned, and to itself as a keyboard comes', () => {
    const scrollTo = vi.fn();
    vi.stubGlobal('scrollTo', scrollTo);
    vi.stubGlobal('innerWidth', 412);
    const view = render(<Strip position="sticky" />);
    vi.stubGlobal('scrollY', 393);
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    expect(scrollTo, 'as wide as before').not.toHaveBeenCalled();
    vi.stubGlobal('innerWidth', 839);
    vi.stubGlobal('scrollY', 0);
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    expect(scrollTo.mock.calls).toEqual([[0, 393]]);
    view.unmount();
    vi.stubGlobal('innerWidth', 412);
    window.dispatchEvent(new Event('resize'));
    expect(scrollTo, 'gone').toHaveBeenCalledTimes(1);
  });

  it('is every page’s title', () => {
    const view = render(<ScreenHeader title="Plan" />);
    screen.getByRole('heading').parentElement!.style.position = 'sticky';
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(room('--k-strip')).toBe('72px');
    view.unmount();
    expect(room('--k-strip')).toBe('');
  });
});
