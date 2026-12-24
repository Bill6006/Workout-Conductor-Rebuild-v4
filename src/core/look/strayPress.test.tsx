import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ByTheClock } from './ByTheClock';
import { applyLook } from './look';
import { REACH, WAIT_MS, guardStrayPress, useStrayPressGuard } from './strayPress';

/**
 * docs/reports/knurl-look.md: a press lands on what its finger saw, or counts for nothing. jsdom
 * draws nothing, so a test says what is where, and when a finger comes down.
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
    now += 5000;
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
    letGo = guardStrayPress();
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

  it('is all that is dropped: who taps on gets through', () => {
    skipThenLog();
    tap(1000);
    tap(150);
    tap(150);
    expect(clicks()).toEqual(['Skip']);
    tap(150);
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
    expect(clicks()).toEqual(['+15 s', '+15 s']);
    // Drawn again beside the finger, it has the taps there: each adds 15 s, however long it is held.
    line.remove();
    there = () => skip;
    for (let more = 0; more < 4; more += 1) tap(200);
    tap(200, {}, WAIT_MS);
    expect(clicks()).toEqual(Array.from({ length: 7 }, () => '+15 s'));
  });

  it('presses nothing for as long as it goes on tapping where that button has gone for good', () => {
    const [less, log] = [button('−15 s', 'rest-shorter'), button('Log set')];
    there = () => less;
    tap(1000);
    tap(150);
    // The second one ended the rest, and one that is over has no −15 s.
    less.remove();
    there = () => log;
    for (let more = 0; more < 6; more += 1) tap(250);
    expect(clicks()).toEqual(['−15 s', '−15 s']);
    tap(WAIT_MS);
    expect(clicks()).toEqual(['−15 s', '−15 s', 'Log set']);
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
      useStrayPressGuard();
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

  /**
   * A rest gives way to the numbers, or to the page behind it, as it runs out, maybe under a finger on
   * its way to Skip; a hold to Start again and Log.
   */
  describe('or one just after the clock has changed the page', () => {
    /** What is drawn where; what comes later lies on top. */
    let drawn = new Map<Element, DOMRect>();
    const draw = (thing: Element, top: number, height = 50, left = 0, width = 412) => {
      drawn.delete(thing);
      drawn.set(thing, new DOMRect(left, top, width, height));
      return thing;
    };
    const ran = (change: () => void) => {
      const clock = render(<ByTheClock ends="12:02:30" over={false} />);
      clock.rerender(<ByTheClock ends="12:02:30" over />);
      change();
      return clock;
    };
    beforeEach(() => {
      drawn = new Map();
      there = (x, y) =>
        [...drawn]
          .reverse()
          .find(
            ([, { left, right, top, bottom }]) => x >= left && x < right && y >= top && y < bottom,
          )?.[0] ?? page;
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        return drawn.get(this) ?? new DOMRect();
      });
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      applyLook({ look: 'knurl' });
    });
    afterEach(() => {
      vi.restoreAllMocks();
      applyLook({ look: 'classic' });
    });
    /** One quick tap after another, each somewhere else. */
    const tapAt = (y: number, x = 200) => tap(10, { x, y }, 10);

    it('presses only what could be pressed there before', () => {
      const [undo, log, arrow] = [button('Undo'), button('Log set'), button('Increase reps')];
      const [skip, next] = [button('Skip'), button('Start again')];
      const [large, line] = [button('+15 s', 'rest-longer'), button('+15 s', 'rest-longer')];
      draw(large, 500);
      draw(undo, 690);
      draw(log, 400);
      draw(arrow, 300, 60, 300, 60);
      draw(skip, 680, 70);
      ran(() => {
        for (const gone of [skip, large]) drawn.delete(gone);
        draw(line, 520);
        draw(next, 600);
        draw(arrow, 318, 60, 300, 60);
      });
      tapAt(715);
      expect(clicks(), 'what the rest lay over').toEqual([]);
      tapAt(625);
      expect(clicks(), 'what was not there').toEqual([]);
      tapAt(370, 330);
      expect(clicks(), 'what was elsewhere').toEqual([]);
      tapAt(560);
      expect(clicks(), 'what was drawn elsewhere').toEqual([]);
      tapAt(340, 330);
      expect(clicks(), 'what has hardly moved').toEqual(['Increase reps']);
      tapAt(425);
      expect(clicks(), 'what stands where it stood').toEqual(['Increase reps', 'Log set']);
      tapAt(540);
      expect(clicks(), 'what is drawn there again').toEqual(['Increase reps', 'Log set', '+15 s']);
      now += WAIT_MS;
      tapAt(715);
      expect(clicks().at(-1), 'seen by now').toBe('Undo');
    });

    it('counts on a button the finger saw there, wherever the clock has put it since', () => {
      const [large, line] = [button('+15 s', 'rest-longer'), button('+15 s', 'rest-longer')];
      const [undo, skip] = [button('Undo'), button('Skip')];
      draw(large, 500, 50, 200, 200);
      draw(skip, 500, 50, 0, 190);
      ran(() => {
        for (const gone of [large, skip]) {
          drawn.delete(gone);
          gone.remove();
        }
        draw(undo, 500);
        draw(line, 700);
      });
      tapAt(520, 300);
      expect(clicks(), 'over something else now').toEqual(['+15 s']);
      tapAt(520, 100);
      expect(clicks(), 'one that has gone for good').toEqual(['+15 s']);
      drawn.delete(undo);
      tapAt(520, 390);
      expect(clicks(), 'over the bare page').toEqual(['+15 s', '+15 s']);
      // The finger taps on, though the wait after the clock is long over.
      for (let more = 0; more < 4; more += 1) tap(200, { x: 300, y: 520 });
      expect(clicks()).toHaveLength(6);
      draw(undo, 500);
      tap(WAIT_MS, { x: 300, y: 520 });
      expect(clicks().at(-1), 'seen by now').toBe('Undo');
    });

    it('goes by what was there before the first of two clocks to see the end', () => {
      const [undo, log, skip] = [button('Undo'), button('Log set'), button('Skip')];
      draw(undo, 690);
      draw(skip, 680, 70);
      // The page has seen it, and the rest's own clock sees it half a moment later.
      ran(() => drawn.delete(skip));
      now += WAIT_MS / 2;
      ran(() => draw(log, 600));
      tapAt(715);
      expect(clicks(), 'uncovered by the first').toEqual([]);
      now += WAIT_MS / 2;
      tapAt(715);
      expect(clicks(), 'seen for long enough').toEqual(['Undo']);
      tapAt(625);
      expect(clicks(), 'not so what the second brought').toEqual(['Undo']);
      now += WAIT_MS / 2;
      tapAt(625);
      expect(clicks()).toEqual(['Undo', 'Log set']);
    });

    it('presses nothing where the finger came down before and goes up after', () => {
      const [undo, skip] = [button('Undo'), button('Skip')];
      draw(undo, 690);
      draw(skip, 680, 70);
      send('pointerdown', { y: 715 });
      ran(() => drawn.delete(skip));
      now += 60;
      expect(send('click', { y: 715 })).toBe(false);
      expect(clicks()).toEqual([]);
      // Down just after it, a press counts for nothing however long it is held.
      draw(skip, 680, 70);
      ran(() => drawn.delete(skip));
      tap(300, { y: 715 }, 300);
      expect(clicks()).toEqual([]);
      tap(10, { y: 715 });
      expect(clicks(), 'the next is a new one').toEqual(['Undo']);
    });

    it('takes nothing from the page itself, as from the shade round a sheet, nor from a key', () => {
      const [skip, log] = [button('Skip'), button('Log set')];
      draw(skip, 680, 70);
      ran(() => {
        drawn.delete(skip);
        draw(log, 690);
      });
      expect(send('pointerdown', { y: 100 })).toBe(true);
      expect(send('click', { y: 100 })).toBe(true);
      expect(send('click', { y: 715, detail: 0 })).toBe(true);
    });

    it('counts after a tap that ended it, in a page that opens with it over, and in Classic', () => {
      const [skip, log] = [button('Skip'), button('Log set')];
      const change = () => {
        drawn.delete(skip);
        draw(log, 690);
      };
      const after = (which: string, ends: () => void) => {
        heard = [];
        now += 5000;
        drawn.delete(log);
        draw(skip, 680, 70);
        ends();
        change();
        tapAt(715);
        expect(clicks(), which).toEqual(['Log set']);
      };
      after('15 s taken off', () => {
        const clock = render(<ByTheClock ends="12:02:30" over={false} />);
        clock.rerender(<ByTheClock ends="12:02:15" over />);
      });
      after('over as the page opens', () => void render(<ByTheClock ends="12:02:30" over />));
      after('over for a while', () => {
        const clock = render(<ByTheClock ends="12:02:30" over />);
        clock.rerender(<ByTheClock ends="12:02:30" over />);
      });
      applyLook({ look: 'classic' });
      after('Classic', () => void ran(() => {}));
      applyLook({ look: 'knurl' });
      Reflect.deleteProperty(document, 'elementFromPoint');
      after('a browser that cannot say what is where', () => void ran(() => {}));
    });
  });
});
