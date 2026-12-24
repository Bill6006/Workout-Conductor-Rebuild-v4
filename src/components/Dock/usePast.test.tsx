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
    const { past, apart, room, stays } = usePast(on, { ...STILL, session: rest, now });
    const line = rest === 'over' && !stays;
    const alone = past || apart;
    return (
      <>
        {/* A pair's parts are its own, so what holds the numbers has no box there. */}
        <div data-front={front}>
          <div data-docked={!alone}>
            {line ? (
              <div data-rest-line style={alone ? { height: room } : undefined}>
                {alone ? null : <i data-form="in-dock" />}
              </div>
            ) : null}
          </div>
        </div>
        <p data-testid="shown">{past ? 'past' : apart ? 'apart' : stays ? 'stays' : 'here'}</p>
        {rest && (alone || !line) ? <i data-form={line || past ? 'line' : 'large'} /> : null}
        <nav aria-label="Primary" />
      </>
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
      if (this.matches('[data-rest-line]'))
        return box(
          at.line!,
          this.children.length > 0 ? 57 : Number.parseFloat(place().style.height),
        );
      if (this.matches('nav')) return box(767, 72);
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
    at.line = 654;
    render(<Page rest="over" />);
    expect(shown(), 'at the bottom').toBe('here');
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

  it('puts no place for it among numbers higher up, until they are at the bottom', () => {
    // 440 of numbers that end at 600, over the 295 the large rest had.
    const view = render(<Page rest="large" />);
    scroll(600);
    expect(shown()).toBe('here');
    Object.assign(at, { edge: 657, line: 540 });
    view.rerender(<Page rest="over" />);
    expect(shown(), 'the rest runs out').toBe('apart');
    expect(place().style.height, 'what is under them stays').toBe('0px');
    scroll(-20, -100);
    expect(shown(), 'on past them').toBe('apart');
    scroll(709, 600);
    expect(shown(), 'back, a hair above it').toBe('apart');
    // It stands where the line stood, and the line where its tools were: nothing else moves.
    scroll(711, 602);
    expect(shown(), 'down to the line').toBe('here');
    scroll(300, 190);
    expect(shown(), 'and with them from there').toBe('here');
    view.rerender(<Page rest={null} />);
    Object.assign(at, { edge: 657, line: 540 });
    view.rerender(<Page rest="over" now={1} />);
    expect(shown(), 'another rest').toBe('apart');
  });

  it('puts none there for a moment, as a finger takes the large rest from the end of the page', () => {
    at.below = 100;
    const view = render(<Page rest="large" />);
    scroll(400);
    view.rerender(<Page rest="over" />);
    expect(shown()).toBe('stays');
    at.below = 900;
    scroll(460, 340);
    expect(shown(), 'before it is drawn').toBe('apart');
    expect(place().style.height).toBe('0px');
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
    scroll(680, 560);
    expect(shown(), 'with room to give it up').toBe('apart');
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

  it('gives it up to a finger that scrolls, not by itself', () => {
    at.below = 100;
    const view = render(<Page rest="large" />);
    scroll(60);
    expect(shown()).toBe('stays');
    // A list opened under it makes the page longer, and closed again as long as before.
    at.below = 900;
    view.rerender(<Page rest="large" now={1} />);
    expect(shown(), 'a second later').toBe('stays');
    scroll(50);
    expect(shown(), 'on down the list').toBe('past');
    view.rerender(<Page rest={null} />);
    at.edge = 767;
    view.rerender(<Page rest="large" now={2} />);
    expect(shown(), 'the next rest').toBe('here');
    at.edge = 60;
    view.rerender(<Page rest="large" now={3} />);
    expect(shown(), 'the page grew over it').toBe('here');
  });

  it('moves nothing as a rest runs out in a line by itself', () => {
    const view = render(<Page rest="large" />);
    scroll(100);
    expect(shown()).toBe('past');
    at.line = -13;
    view.rerender(<Page rest="over" />);
    expect(shown()).toBe('apart');
    expect(place().style.height).toBe('0px');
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
