import { act, render, screen } from '@testing-library/react';
import { useRef, type CSSProperties } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyLook } from '../../core/look/look';
import type { RestState } from '../../core/state/session';
import { RestTimer } from '../RestTimer/RestTimer';
import { ScreenHeader } from '../Screen/Screen';
import { Dock } from './Dock';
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
const settling = () => 'settling' in page.dataset;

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
const dock = (what: 'start' | 'logger' | 'taller', docked = true, holds = '') => (
  <Dock className={what} docked={docked} holds={holds}>
    {what}
  </Dock>
);

beforeEach(() => {
  applyLook({ look: 'knurl' });
  vi.stubGlobal('ResizeObserver', Watch);
  page.removeAttribute('style');
  delete page.dataset.settling;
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
    expect(page.getAttribute('style') ?? '').toBe('');
    expect(settling()).toBe(false);
  });
});

/**
 * A finger that taps twice taps the same place, and what stands there has just changed: Log makes
 * way for the rest, Skip for Log. The second tap is nobody's.
 */
describe('a press just after what is docked has changed', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
  });
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  it('waits, from before the change is drawn until a double tap is past', () => {
    const view = render(dock('logger', true, 'log a 1'));
    expect(settling(), 'a page just opened').toBe(false);
    view.rerender(dock('logger', true, 'log a 2'));
    expect(settling()).toBe(true);
    wait(SETTLE_MS - 1);
    expect(settling()).toBe(true);
    wait(1);
    expect(settling()).toBe(false);
    // Longer than the taps of a double tap are apart, and no longer than the logger's own wait.
    expect(SETTLE_MS).toBeGreaterThanOrEqual(400);
    expect(SETTLE_MS).toBeLessThanOrEqual(450);
  });

  it('waits again for another set, another place and a dock that leaves', () => {
    const view = render(dock('logger', true, 'log a 1'));
    view.rerender(dock('logger', true, 'log a 1'));
    expect(settling(), 'the same set').toBe(false);
    view.rerender(dock('logger', true, 'log a 2'));
    expect(settling(), 'the next set').toBe(true);
    wait(SETTLE_MS);
    view.rerender(dock('logger', false, 'log a 2'));
    expect(settling(), 'in the page').toBe(true);
    wait(SETTLE_MS);
    view.unmount();
    expect(settling(), 'gone').toBe(true);
    wait(SETTLE_MS);
    expect(settling()).toBe(false);
  });

  it('counts from the last change', () => {
    const view = render(dock('logger', true, 'log a 1'));
    view.rerender(dock('logger', true, 'log a 2'));
    wait(SETTLE_MS - 50);
    view.rerender(dock('logger', true, 'log a 3'));
    wait(SETTLE_MS - 50);
    expect(settling()).toBe(true);
    wait(50);
    expect(settling()).toBe(false);
  });

  it('waits for a rest that changes its form or goes', () => {
    const view = render(timer('large'));
    view.rerender(timer('line'));
    expect(settling(), 'one line').toBe(true);
    wait(SETTLE_MS);
    view.unmount();
    expect(settling(), 'it goes').toBe(true);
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
