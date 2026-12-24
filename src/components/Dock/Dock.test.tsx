import { act, fireEvent, render, screen } from '@testing-library/react';
import { useRef, type CSSProperties } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyLook } from '../../core/look/look';
import type { RestState } from '../../core/state/session';
import { RestTimer } from '../RestTimer/RestTimer';
import { ScreenHeader } from '../Screen/Screen';
import { ToastProvider } from '../Toast/Toast';
import { useToast } from '../Toast/useToast';
import { Dock } from './Dock';
import { useOverDock, useStrip } from './useDock';

/** Each part stands as tall as this says. */
const TALL: Record<string, number> = {
  start: 94,
  logger: 430,
  taller: 640,
  strip: 126,
  header: 72,
  message: 100,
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
  });
});

/** The rest is drawn anew as it starts again or is over, maybe under a finger that taps on. */
describe('what a finger tapping on has of the rest', () => {
  const tapped = (form: 'large' | 'line' | 'in-dock', now: string) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(now) });
    const view = render(timer(form));
    const buttons = [...view.container.querySelectorAll('[data-tap]')];
    const names = buttons.map((one) => [one.textContent, one.getAttribute('data-tap')]);
    view.unmount();
    return names;
  };
  const [shorter, longer] = [
    ['−15 s', 'rest-shorter'],
    ['+15 s', 'rest-longer'],
  ];
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is one +15 s and one −15 s, wherever it stands', () => {
    for (const form of ['large', 'line', 'in-dock'] as const)
      expect(tapped(form, '2026-09-02T12:00:30.000Z'), form).toEqual([shorter, longer]);
  });

  it('is no −15 s where one that is over shows none', () => {
    const over = '2026-09-02T12:01:30.000Z';
    for (const form of ['line', 'in-dock'] as const)
      expect(tapped(form, over), form).toEqual([longer]);
    expect(tapped('large', over)).toEqual([shorter, longer]);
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

/** On a tall screen the numbers may end higher up than the bottom, and go with the page from there. */
describe('a message, and what is docked', () => {
  let numbers = { top: 0, bottom: 0 };
  function Message({ shown }: { shown: boolean }) {
    const message = useRef<HTMLDivElement>(null);
    useOverDock(message, shown);
    return <div ref={message} className="message" data-testid="message" />;
  }
  const tabs = <nav aria-label="Primary" />;
  const screenWith = ({ docked = true, shown = true, changed = false } = {}) => (
    <>
      {changed ? <p>what the set changed</p> : null}
      {dock('logger', docked)}
      <Message shown={shown} />
      {tabs}
    </>
  );
  const over = (message = screen.getByTestId('message')) =>
    message.style.getPropertyValue('--k-over-dock');
  const scrolled = (to: typeof numbers) => {
    numbers = to;
    fireEvent.scroll(window);
  };

  beforeEach(() => {
    numbers = { top: 434, bottom: 764 };
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const box = this.tagName === 'NAV' ? { top: 764, bottom: 839 } : numbers;
      return { ...box, height: box.bottom - box.top } as DOMRect;
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('stands over it, wherever that is, or in the room under it', () => {
    render(screenWith());
    expect(over()).toBe('330px');
    scrolled({ top: 351, bottom: 681 });
    expect(over(), 'no room for it under that').toBe('413px');
    scrolled({ top: 300, bottom: 640 });
    expect(over(), 'just room').toBe('0px');
    scrolled({ top: 301, bottom: 641 });
    expect(over(), 'just none').toBe('463px');
  });

  it('keeps clear of it as the page changes, though nobody scrolls', async () => {
    const view = render(screenWith());
    await act(async () => {});
    expect(over()).toBe('330px');
    numbers = { top: 351, bottom: 681 };
    view.rerender(screenWith({ changed: true }));
    await act(async () => {});
    expect(over()).toBe('413px');
    view.rerender(screenWith({ changed: true, docked: false }));
    await act(async () => {});
    expect(over()).toBe('0px');
  });

  it('is on the screen in full, over the bar on top if it has to be', () => {
    page.style.setProperty('--k-strip', '97px');
    numbers = { top: 180, bottom: 764 };
    render(screenWith());
    expect(over(), 'over the bar').toBe('584px');
    scrolled({ top: 60, bottom: 764 });
    expect(over(), 'no room over that either').toBe('640px');
  });

  it('keeps clear of what takes its place at the bottom, just as tall', async () => {
    const either = (numbersThere: boolean) => (
      <>
        {dock('start', numbersThere)}
        {dock('start', !numbersThere)}
        <Message shown />
        {tabs}
      </>
    );
    const view = render(either(true));
    await act(async () => {});
    numbers = { top: 670, bottom: 764 };
    view.rerender(either(false));
    await act(async () => {});
    expect(over()).toBe('94px');
  });

  it('covers as little as it can with too little room on either side', () => {
    numbers = { top: 85, bottom: 680 };
    render(screenWith());
    expect(over(), 'a little more over it').toBe('640px');
    scrolled({ top: 84, bottom: 680 });
    expect(over(), 'as much under it').toBe('0px');
    scrolled({ top: -100, bottom: 650 });
    expect(over(), 'most of it scrolled away').toBe('0px');
  });

  it('keeps clear of a rest whose line is a clock again', async () => {
    render(screenWith());
    await act(async () => {});
    numbers = { top: 513, bottom: 764 };
    page.style.setProperty('--k-docked', '251px');
    await act(async () => {});
    expect(over()).toBe('251px');
  });

  it('is placed as the screen turns, and no more once it is gone', () => {
    const view = render(screenWith());
    numbers = { top: 351, bottom: 681 };
    fireEvent(window, new Event('resize'));
    expect(over()).toBe('413px');
    view.rerender(screenWith({ shown: false }));
    numbers = { top: 434, bottom: 764 };
    fireEvent(window, new Event('resize'));
    expect(over()).toBe('413px');
  });

  it('is left alone in Classic, which docks nothing', () => {
    applyLook({ look: 'classic' });
    render(screenWith());
    expect(screen.getByTestId('message')).not.toHaveAttribute('style');
  });

  it('is what the app says after a tap', () => {
    function Say() {
      const toast = useToast();
      return (
        <button type="button" onClick={() => toast.show('Added 30 s to this rest.')}>
          say
        </button>
      );
    }
    render(
      <ToastProvider>
        <Say />
        {dock('logger')}
        {tabs}
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'say' }));
    expect(over(screen.getByText('Added 30 s to this rest.').parentElement!)).toBe('330px');
  });
});
