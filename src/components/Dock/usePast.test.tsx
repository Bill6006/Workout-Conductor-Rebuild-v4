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
  const STILL = { editing: null, viewing: null, panels: null, tall: true };

  function Page({ on = true, rest = null, now = 0 }: { on?: boolean; rest?: Rest; now?: number }) {
    const { past, room } = usePast(on, { ...STILL, session: rest, now });
    const line = rest === 'over';
    return (
      // A pair's parts are its own, so what holds the numbers has no box there.
      <div data-front="true">
        <div data-docked={!past}>
          {line ? (
            <div data-rest-line style={past ? { height: room } : undefined}>
              {past ? null : <i data-form="in-dock" />}
            </div>
          ) : null}
        </div>
        <p data-testid="shown">{past ? 'past' : 'here'}</p>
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
    document.documentElement.style.setProperty('--k-strip', '126px');
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      if (this.matches('[data-docked]')) return box(at.edge - 440, 440);
      if (this.matches('[data-rest-line]')) return box(at.line!, 57);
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
    expect(shown(), 'the page’s end would jump').toBe('here');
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

  it('sees a rest run out where nobody scrolls, and a second later at the latest', () => {
    at.below = 100;
    const view = render(<Page rest="large" />);
    scroll(60);
    expect(shown(), 'large, at the page’s end').toBe('here');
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
