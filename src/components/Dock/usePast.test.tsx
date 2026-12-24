import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePast } from './usePast';

/**
 * docs/reports/knurl-look.md: the rest's clock is on the screen wherever the page is scrolled to.
 * jsdom draws nothing, so each test says where things are: the bar on top reaches 126 down.
 */
describe('an exercise scrolled past', () => {
  /** Its numbers' lower edge, and the place of the rest's line in them; null: it has none. */
  const at = { edge: 767, line: null as number | null, below: 900 };
  const HIGH: Record<string, number> = { large: 295, line: 56, 'in-dock': 57 };
  const box = (top: number, height: number) => ({ top, height, bottom: top + height }) as DOMRect;
  type Rest = 'large' | 'over' | null;
  interface PageProps {
    on?: boolean;
    rest?: Rest;
    now?: number;
    /** The set to log, not another exercise looked at. */
    front?: boolean;
  }
  const STILL = { editing: null, viewing: null, panels: null, tall: true };

  function Page({ on = true, rest = null, now = 0, front = true }: PageProps) {
    const { past, room, stays } = usePast(on, { ...STILL, session: rest, now });
    const line = rest === 'over' && !stays;
    return (
      // A pair's parts are its own, so what holds the numbers has no box there.
      <div data-front={front}>
        <div data-docked={!past}>
          {line ? (
            <div data-rest-line style={past ? { height: room } : undefined}>
              {past ? null : <i data-form="in-dock" />}
            </div>
          ) : null}
        </div>
        <p data-testid="shown">{past ? 'past' : stays ? 'stays' : 'here'}</p>
        {rest && (past || !line) ? <i data-form={line || past ? 'line' : 'large'} /> : null}
      </div>
    );
  }
  const shown = () => screen.getByTestId('shown').textContent;
  const place = () => document.querySelector<HTMLElement>('[data-rest-line]')!;
  const scroll = (edge: number, line: number | null = at.line) => {
    Object.assign(at, { edge, line });
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
  };
  const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;

  beforeEach(() => {
    Object.assign(at, { edge: 767, line: null, below: 900 });
    vi.stubGlobal('scrollY', 600);
    document.documentElement.style.setProperty('--k-strip', '126px');
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      if (this.matches('[data-docked]')) return box(at.edge - 440, 440);
      if (this.matches('[data-rest-line]')) return box(at.line!, 57);
      if (this.matches('[data-form="large"]')) return box(472, 295);
      return box(0, 0);
    });
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return HIGH[this.dataset.form ?? ''] ?? 0;
      },
    });
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      get: () => window.innerHeight + window.scrollY + at.below,
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', own);
    Reflect.deleteProperty(document.documentElement, 'scrollHeight');
    document.documentElement.removeAttribute('style');
  });

  it('is past once nothing of it shows under the bar on top, and back well into the screen', () => {
    render(<Page />);
    expect(shown()).toBe('here');
    scroll(130);
    expect(shown(), 'its last line').toBe('here');
    scroll(120);
    expect(shown(), 'gone').toBe('past');
    scroll(380);
    expect(shown(), 'on the way back').toBe('past');
    scroll(460);
    expect(shown(), 'back').toBe('here');
  });

  it('gives the large rest up for a line where there is page left to read under it', () => {
    render(<Page rest="large" />);
    at.below = 200;
    scroll(120);
    expect(shown(), 'the page’s end would jump').toBe('stays');
    at.below = 300;
    scroll(110);
    expect(shown()).toBe('past');
    // Shrunk, it has given the page 240 px: that brings nothing back.
    at.below = 60;
    scroll(100);
    expect(shown()).toBe('past');
  });

  it('keeps the rest’s line in the numbers as long as it is in sight there, to the pixel', () => {
    render(<Page rest="over" />);
    scroll(240, 127);
    expect(shown(), 'just under the bar').toBe('here');
    scroll(238, 125);
    expect(shown(), 'going under it').toBe('past');
    // Its place stays as high as it was, so nothing on the page moves as it goes.
    expect(place().style.height).toBe('57px');
    scroll(-300, -413);
    expect(place().style.height).toBe('57px');
    scroll(239, 126);
    expect(shown(), 'its place in sight again').toBe('here');
    expect(place().style.height).toBe('');
  });

  it('leaves the large rest as it is at the end of the page, over too, or the page would drop', () => {
    at.below = 200;
    const view = render(<Page rest="large" />);
    scroll(460);
    expect(shown(), 'the numbers just above it').toBe('stays');
    view.rerender(<Page rest="over" />);
    expect(shown(), 'over').toBe('stays');
    scroll(560);
    expect(shown(), 'a little way back').toBe('stays');
    at.below = 320;
    scroll(680);
    expect(shown(), 'with room to give it up').toBe('here');
    view.rerender(<Page rest="over" front={false} />);
    at.below = 100;
    view.rerender(<Page rest="large" front={false} />);
    expect(shown(), 'another exercise looked at').toBe('stays');
  });

  it('gives it up where the numbers are next, or nothing can drop', () => {
    at.below = 200;
    render(<Page rest="large" />);
    scroll(500);
    expect(shown(), 'the numbers show from behind it').toBe('here');
    vi.stubGlobal('scrollY', 0);
    scroll(460);
    expect(shown(), 'a page that does not scroll').toBe('here');
  });

  it('sees at once that a list opened makes the page longer', () => {
    at.below = 100;
    render(<Page rest="large" />);
    scroll(60);
    expect(shown()).toBe('stays');
    at.below = 900;
    act(() => {
      screen.getByTestId('shown').dispatchEvent(new Event('toggle'));
    });
    expect(shown()).toBe('past');
  });

  it('sees a rest run out where nobody scrolls, and a second later at the latest', () => {
    const view = render(<Page rest="large" />);
    scroll(200);
    expect(shown(), 'large, the end of the numbers in sight').toBe('here');
    at.line = -53;
    view.rerender(<Page rest="over" />);
    expect(shown(), 'over: its line would be out of sight in the numbers').toBe('past');
    expect(place().style.height).toBe('57px');
    at.line = 400;
    at.edge = 513;
    view.rerender(<Page rest="over" now={1} />);
    expect(shown(), 'the page grew over it').toBe('here');
  });

  it('has the line’s place ready for a rest that runs out at the bottom by itself', () => {
    const view = render(<Page rest="large" />);
    scroll(100);
    expect(shown()).toBe('past');
    at.line = -13;
    view.rerender(<Page rest="over" />);
    expect(shown()).toBe('past');
    expect(place().style.height).toBe('56px');
  });

  it('is never past where nothing is drawn, nor where it is not asked', () => {
    const view = render(<Page />);
    scroll(100);
    expect(shown()).toBe('past');
    view.rerender(<Page on={false} />);
    expect(shown()).toBe('here');
    vi.mocked(Element.prototype.getBoundingClientRect).mockReturnValue(box(0, 0));
    view.rerender(<Page />);
    expect(shown()).toBe('here');
  });
});
