import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyLook } from './look';
import { REACH, WAIT_MS, guardSecondTap, useSecondTapGuard } from './secondTap';

/**
 * docs/reports/knurl-look.md: a double tap presses one thing. jsdom draws nothing, so a test says
 * what is under the finger.
 */
describe('the second half of a double tap', () => {
  let under: Element[] = [];
  let letGo = () => {};
  const page = document.createElement('main');
  const patches = () => document.querySelectorAll<HTMLElement>('[data-second-tap]');
  const button = (name: string, tap?: string) => {
    const made = document.createElement('button');
    made.textContent = name;
    if (tap) made.dataset.tap = tap;
    page.append(made);
    return made;
  };
  /** A finger's press where `what` is, at 200 by 300; `then` is what the page does about it. */
  const tap = (what: Element, then: () => void = () => {}, detail = 1) => {
    under = [what];
    const press = { bubbles: true, cancelable: true, clientX: 200, clientY: 300, detail };
    what.addEventListener('click', then, { once: true });
    what.dispatchEvent(new MouseEvent('pointerdown', press));
    what.dispatchEvent(new MouseEvent('click', press));
  };
  const frame = () => vi.advanceTimersToNextFrame();

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.append(page);
    Object.defineProperty(document, 'elementsFromPoint', {
      configurable: true,
      // Whatever lies over the spot is hit first.
      value: (x: number, y: number) => [...(x === 200 && y === 300 ? patches() : []), ...under],
    });
    letGo = guardSecondTap();
  });
  afterEach(() => {
    letGo();
    vi.runAllTimers();
    vi.useRealTimers();
    page.replaceChildren();
    page.remove();
    Reflect.deleteProperty(document, 'elementsFromPoint');
  });

  it('presses nothing once what was tapped has gone from under the finger', () => {
    const skip = button('Skip');
    const log = button('Log set');
    tap(skip, () => (under = [log]));
    expect(patches()).toHaveLength(0);
    frame();
    const [patch] = patches();
    expect(patch).toHaveAttribute('aria-hidden', 'true');
    // Round the spot, and further than the halves of a double tap land apart.
    expect(patch?.style.cssText).toContain(`left: ${200 - REACH}px; top: ${300 - REACH}px`);
    expect(patch?.style.width).toBe('80px');
    expect(REACH).toBeGreaterThanOrEqual(30);
    vi.advanceTimersByTime(WAIT_MS - 1);
    expect(patches()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(patches()).toHaveLength(0);
    // Longer than the taps of a double tap are apart, and no longer than the logger's own wait.
    expect(WAIT_MS).toBeGreaterThanOrEqual(400);
    expect(WAIT_MS).toBeLessThanOrEqual(450);
  });

  it('is caught where it comes before the next frame', () => {
    const skip = button('Skip');
    const log = button('Log set');
    tap(skip, () => (under = [log]));
    log.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect(patches()).toHaveLength(1);
  });

  it('waits for a finger that taps on to stop, and leaves the focus where it is', () => {
    const less = button('−15 s');
    tap(less, () => (under = [button('Continue')]));
    frame();
    for (let more = 0; more < 5; more += 1) {
      vi.advanceTimersByTime(WAIT_MS - 100);
      const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      patches()[0]!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      patches()[0]!.dispatchEvent(down);
      patches()[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
      expect(down.defaultPrevented).toBe(true);
    }
    expect(patches()).toHaveLength(1);
    vi.advanceTimersByTime(WAIT_MS);
    expect(patches()).toHaveLength(0);
  });

  it('counts, and so does every tap after it, on what stays where it was', () => {
    const more = button('Increase weight');
    let pressed = 0;
    for (let taps = 0; taps < 10; taps += 1) {
      tap(more, () => (pressed += 1));
      frame();
      vi.advanceTimersByTime(80);
    }
    expect(pressed).toBe(10);
    expect(patches()).toHaveLength(0);
  });

  it('counts on the same button drawn again under the finger', () => {
    const large = button('+15 s', 'rest-longer');
    tap(large, () => (under = [button('+15 s', 'rest-longer')]));
    frame();
    expect(patches()).toHaveLength(0);
    tap(large, () => (under = [button('Skip')]));
    frame();
    expect(patches()).toHaveLength(1);
  });

  it('does not close a sheet that came up under the finger, by the shade round it', () => {
    const [sheet, next] = [document.createElement('div'), document.createElement('div')];
    page.append(sheet, next);
    tap(button('Options'), () => (under = [sheet]));
    frame();
    expect(patches()).toHaveLength(1);
    vi.advanceTimersByTime(WAIT_MS);
    // Closed by its shade, with another one under it.
    tap(sheet, () => (under = [next]));
    frame();
    expect(patches()).toHaveLength(1);
  });

  it('is caught where the page takes its time to change', () => {
    tap(button('Skip'));
    vi.advanceTimersByTime(300);
    expect(patches()).toHaveLength(0);
    under = [button('Log set')];
    frame();
    expect(patches()).toHaveLength(1);
  });

  it('is known by the browser’s own count where a mouse made it, with no patch', () => {
    const presses: string[] = [];
    const click = (what: Element, detail: number) => {
      under = [what];
      const place = { bubbles: true, cancelable: true, clientX: 200, clientY: 300 };
      what.dispatchEvent(new PointerEvent('click', { ...place, detail, pointerType: 'mouse' }));
      frame();
    };
    const counting = (name: string) => {
      const made = button(name);
      made.addEventListener('click', () => presses.push(name));
      return made;
    };
    const skip = counting('Skip');
    const log = counting('Log set');
    click(skip, 1);
    click(log, 2);
    click(log, 3);
    expect(presses, 'a double click, and one more').toEqual(['Skip']);
    // Another click of its own counts, however soon, and so does a double one on what stays.
    click(log, 1);
    click(log, 2);
    expect(presses).toEqual(['Skip', 'Log set', 'Log set']);
    expect(patches()).toHaveLength(0);
  });

  it('is nobody’s matter once a double tap is past, nor for a key', () => {
    const start = button('Start');
    const done = button('Done');
    tap(start);
    vi.advanceTimersByTime(WAIT_MS + 50);
    under = [done];
    frame();
    expect(patches(), 'a change later on').toHaveLength(0);
    tap(start, () => (under = [done]), 0);
    frame();
    expect(patches(), 'the keyboard').toHaveLength(0);
  });

  it('is let by in a browser that cannot say what is under the finger', () => {
    const skip = button('Skip');
    Reflect.deleteProperty(document, 'elementsFromPoint');
    const failed = vi.fn((event: Event) => event.preventDefault());
    window.addEventListener('error', failed);
    tap(skip);
    frame();
    window.removeEventListener('error', failed);
    expect(failed).not.toHaveBeenCalled();
    expect(patches()).toHaveLength(0);
  });

  it('is the browser’s own matter in Classic, as it always was', () => {
    letGo();
    function App() {
      useSecondTapGuard();
      return null;
    }
    const leaves = () => {
      tap(button('Not now'), () => (under = [button('Increase reserve')]));
      frame();
      return patches().length;
    };
    applyLook({ look: 'classic' });
    const view = render(<App />);
    expect(leaves(), 'Classic').toBe(0);
    act(() => applyLook({ look: 'knurl' }));
    expect(leaves(), 'Knurl').toBe(1);
    act(() => applyLook({ look: 'classic' }));
    vi.advanceTimersByTime(WAIT_MS);
    expect(leaves(), 'Classic again').toBe(0);
    view.unmount();
  });
});
