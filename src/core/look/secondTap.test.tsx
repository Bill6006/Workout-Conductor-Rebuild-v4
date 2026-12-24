import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyLook } from './look';
import { REACH, WAIT_MS, guardSecondTap, useSecondTapGuard } from './secondTap';

/**
 * docs/reports/knurl-look.md: a double tap presses one thing. jsdom draws nothing, so a test says
 * what is where, and when a finger comes down.
 */
describe('the second half of a double tap', () => {
  /** What is on the page at a spot. */
  let there: (x: number, y: number) => Element = () => document.body;
  /** What reached the page. */
  let heard: string[] = [];
  let letGo = () => {};
  let now = 0;
  let page = document.createElement('main');

  const button = (name: string, tap?: string) => {
    const made = document.createElement('button');
    made.textContent = name;
    if (tap) made.dataset.tap = tap;
    page.append(made);
    return made;
  };
  interface Press {
    x?: number;
    y?: number;
    detail?: number;
    pointerType?: string;
  }
  /** One event of a press, as the browser sends it; whether the page may answer it. */
  const send = (kind: string, { x = 200, y = 300, detail = 1, pointerType = 'touch' }: Press) => {
    const event = new PointerEvent(kind, {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      detail: kind === 'pointerdown' ? 0 : detail,
      pointerType,
    });
    Object.defineProperty(event, 'timeStamp', { value: now });
    there(x, y).dispatchEvent(event);
    return !event.defaultPrevented;
  };
  /** A finger that comes down so long after the last tap, and is up again after `held`. */
  const tap = (after: number, press: Press = {}, held = 60) => {
    now += after;
    send('pointerdown', press);
    now += held;
    send('mousedown', press);
    send('click', press);
  };
  const clicks = () => heard.filter((one) => one.startsWith('click')).map((one) => one.slice(6));

  beforeEach(() => {
    heard = [];
    now = 5000;
    page = document.createElement('main');
    document.body.append(page);
    for (const kind of ['pointerdown', 'mousedown', 'click'])
      page.addEventListener(kind, (event) => {
        heard.push(`${kind} ${(event.target as Element).textContent}`);
      });
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: (x: number, y: number) => there(x, y),
    });
    letGo = guardSecondTap();
  });
  afterEach(() => {
    letGo();
    there = () => document.body;
    page.remove();
    Reflect.deleteProperty(document, 'elementFromPoint');
  });

  /** Skip gives way to Log where it stood, as it is pressed. */
  const skipThenLog = () => {
    const [skip, log] = [button('Skip'), button('Log set')];
    there = () => skip;
    skip.addEventListener('click', () => {
      there = () => log;
    });
  };

  it('presses nothing once what was tapped has gone from where it was', () => {
    skipThenLog();
    tap(1000);
    expect(clicks()).toEqual(['Skip']);
    heard = [];
    tap(180, { x: 212, y: 291 });
    expect(heard, 'neither the press nor the focus').toEqual([]);
    // Longer than the taps of a double tap are apart, and no longer than the logger's own wait.
    expect(WAIT_MS).toBeGreaterThanOrEqual(400);
    expect(WAIT_MS).toBeLessThanOrEqual(450);
    expect(REACH).toBeGreaterThanOrEqual(30);
    // A press the finger means comes a moment later.
    tap(WAIT_MS);
    expect(clicks()).toEqual(['Log set']);
  });

  it('is let go of with everything the browser would do for it', () => {
    skipThenLog();
    tap(1000);
    now += 100;
    expect(send('pointerdown', {}), 'a drag, or a mousedown to come').toBe(false);
    expect(send('mousedown', {}), 'the focus').toBe(false);
    expect(send('click', {}), 'a link, or a box to tick').toBe(false);
  });

  it('presses nothing for as long as the finger taps on', () => {
    skipThenLog();
    tap(1000);
    for (let more = 0; more < 6; more += 1) tap(WAIT_MS - 100);
    expect(clicks()).toEqual(['Skip']);
    tap(WAIT_MS);
    expect(clicks()).toEqual(['Skip', 'Log set']);
  });

  it('presses nothing where the page changes between its coming down and going up', () => {
    const [start, done] = [button('Start'), button('Done')];
    there = () => start;
    tap(1000);
    now += 150;
    send('pointerdown', {});
    there = () => done;
    now += 60;
    send('click', {});
    expect(clicks()).toEqual(['Start']);
  });

  it('presses nothing however long it is held, and the next press is a new one', () => {
    skipThenLog();
    tap(1000);
    tap(200, {}, WAIT_MS + 20);
    expect(clicks()).toEqual(['Skip']);
    tap(WAIT_MS);
    expect(clicks()).toEqual(['Skip', 'Log set']);
  });

  it('counts, and so does every tap after it, on what stays where it was', () => {
    const more = button('Increase weight');
    there = () => more;
    for (let taps = 0; taps < 10; taps += 1) tap(60);
    expect(clicks()).toHaveLength(10);
  });

  it('counts on the same button drawn again under the finger', () => {
    const [large, line, skip] = [
      button('+15 s', 'rest-longer'),
      button('+15 s', 'rest-longer'),
      button('Skip'),
    ];
    there = () => large;
    tap(1000);
    there = () => line;
    tap(150);
    there = () => skip;
    tap(150);
    expect(clicks()).toEqual(['+15 s', '+15 s']);
  });

  it('counts on another part of the same slider', () => {
    const slider = document.createElement('div');
    slider.dataset.tap = 'length';
    slider.innerHTML = '<span>30</span><i>puck</i>';
    page.append(slider);
    // The puck comes to the stop that was tapped, and is dragged on from there.
    there = () => slider.firstElementChild!;
    slider.addEventListener('click', () => {
      there = () => slider.lastElementChild!;
    });
    tap(1000);
    tap(150);
    expect(clicks()).toEqual(['30', 'puck']);
  });

  it('counts beside a near miss, and on something else on the page', () => {
    const [arrow, tab] = [button('Decrease reps'), button('Notes')];
    there = (x) => (x > 210 ? arrow : page);
    tap(1000, { x: 205 });
    heard = [];
    tap(200, { x: 220 });
    expect(clicks(), 'missed by a hair, then hit').toEqual(['Decrease reps']);
    // What was tapped goes; what is further off than the halves of a double tap is meant.
    there = (x) => (x > 210 ? tab : page);
    tap(200, { x: 220 + REACH + 1 });
    expect(clicks()).toEqual(['Decrease reps', 'Notes']);
  });

  it('does not close a sheet that came up under the finger, by the shade round it', () => {
    const shade = (name: string) => {
      const made = document.createElement('div');
      made.textContent = name;
      page.append(made);
      return made;
    };
    const [sheet, next] = [shade('sheet'), shade('next')];
    there = () => sheet;
    sheet.addEventListener('click', () => {
      there = () => next;
    });
    tap(1000);
    tap(150);
    expect(clicks()).toEqual(['sheet']);
  });

  it('is known by the browser’s own count where a mouse made it', () => {
    const mouse = { pointerType: 'mouse' };
    skipThenLog();
    tap(1000, mouse);
    tap(100, { ...mouse, detail: 2 });
    tap(100, { ...mouse, detail: 3 });
    expect(clicks(), 'a double click, and one more').toEqual(['Skip']);
    // A click of its own counts, however soon, and so does a double one on what stays.
    tap(20, { ...mouse, detail: 1 });
    tap(100, { ...mouse, detail: 2 });
    expect(clicks()).toEqual(['Skip', 'Log set', 'Log set']);
  });

  it('is not the keyboard’s, nor a browser’s that cannot say what is where', () => {
    skipThenLog();
    tap(1000);
    now += 50;
    expect(send('click', { detail: 0 }), 'a key').toBe(true);
    Reflect.deleteProperty(document, 'elementFromPoint');
    const failed = vi.fn((event: Event) => event.preventDefault());
    window.addEventListener('error', failed);
    tap(50);
    window.removeEventListener('error', failed);
    expect(failed).not.toHaveBeenCalled();
    expect(clicks()).toEqual(['Skip', 'Log set', 'Log set']);
  });

  it('counts in Classic, as it always did', () => {
    letGo();
    function App() {
      useSecondTapGuard();
      return null;
    }
    const twice = () => {
      page.replaceChildren();
      heard = [];
      skipThenLog();
      tap(1000);
      tap(150);
      return clicks();
    };
    applyLook({ look: 'classic' });
    const view = render(<App />);
    expect(twice(), 'Classic').toEqual(['Skip', 'Log set']);
    act(() => applyLook({ look: 'knurl' }));
    expect(twice(), 'Knurl').toEqual(['Skip']);
    act(() => applyLook({ look: 'classic' }));
    expect(twice(), 'Classic again').toEqual(['Skip', 'Log set']);
    view.unmount();
  });
});
