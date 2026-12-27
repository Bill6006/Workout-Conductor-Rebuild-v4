import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { applyLook } from '../../core/look/look';
import { SetLogger, type SetLoggerValues } from './SetLogger';

type SetLoggerProps = ComponentProps<typeof SetLogger>;
const target = {
  kind: 'working' as const,
  reps: [4, 6] as [number, number],
  rir: 2,
  weight: 185,
  label: 'Set 2 of 4',
};
const start: SetLoggerValues = { weight: 185, reps: 6, rir: 2 };

function shown(more: Partial<SetLoggerProps> = {}) {
  const onCommit = vi.fn();
  const onChange = vi.fn();
  const logger = (extra: Partial<SetLoggerProps> = {}) => (
    <SetLogger
      units="lb"
      target={target}
      initial={start}
      mode="log"
      weightStep={5}
      onCommit={onCommit}
      onChange={onChange}
      {...more}
      {...extra}
    />
  );
  const { rerender, unmount } = render(logger());
  onChange.mockClear();
  return {
    onCommit,
    onChange,
    unmount,
    now: (extra: Partial<SetLoggerProps>) => rerender(logger(extra)),
  };
}

type Field = 'weight' | 'reps' | 'rir' | 'total';
const wheel = (field: Field) => document.querySelector<HTMLElement>(`[data-field="${field}"]`)!;
/** The number the logger has, and says. */
const says = (field: Field) =>
  screen.getByTestId(`logger-${field}`).querySelector('.number')!.textContent;
/** The number in the window of a wheel that turns, or null once it stands still. */
const inWindow = (field: Field) =>
  wheel(field).querySelector<HTMLElement>('[data-turning] [data-near="true"]');
const passing = (field: Field) => inWindow(field)?.textContent ?? null;
/** How many pixels that number stands under the middle of the window. */
const off = (field: Field) => parseFloat(inWindow(field)!.style.transform.split('(')[1]!);
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

/** A finger that comes down on a wheel, on the test's own clock. A number is 32 px here. */
function finger(on: Element, id = 1, button = 0) {
  let y = 100;
  let under = on;
  const send = (kind: string, between: readonly { clientY: number; timeStamp: number }[] = []) => {
    const event = new PointerEvent(kind, {
      bubbles: true,
      cancelable: true,
      pointerId: id,
      isPrimary: id === 1,
      button,
      pointerType: 'touch',
      clientY: y,
    });
    Object.defineProperty(event, 'timeStamp', { value: performance.now() });
    event.getCoalescedEvents = () => between as PointerEvent[];
    act(() => void under.dispatchEvent(event));
  };
  send('pointerdown');
  const hand = {
    /** On something else from here on: a mouse leaves what it pressed, a finger does not. */
    over(other: Element) {
      under = other;
      return hand;
    },
    /** So many pixels in one frame, which a fast screen has seen the half of on the way. */
    dart(px: number) {
      const half = { clientY: y + px / 2, timeStamp: performance.now() + 8 };
      pass(16);
      y += px;
      send('pointermove', [half, { clientY: y, timeStamp: performance.now() }]);
      return hand;
    },
    /** So many pixels, a little at a time as a screen tells it, at so many a second. */
    go(px: number, speed = 80) {
      const steps = Math.max(1, Math.round((Math.abs(px) / speed) * 125));
      for (let step = 0; step < steps; step += 1) {
        pass(8);
        y += px / steps;
        send('pointermove');
      }
      return hand;
    },
    up: () => send('pointerup'),
    /** The phone takes the finger for itself. */
    taken: () => send('pointercancel'),
  };
  return hand;
}
/** The slop, where a finger may still be tapping, and so many numbers on from there. */
const numbers = (count: number) => Math.sign(count) * 4 + count * 32;
const turn = (field: Field, count: number) => {
  finger(wheel(field).querySelector('.value')!).go(numbers(count)).up();
  pass(400);
};
const flick = (field: Field, px: number, speed: number, id = 1) =>
  finger(wheel(field).querySelector('.value')!, id).go(px, speed).up();
/** Whether the page may have a finger that moves on something, as the browser asks. Two pinch. */
const mayScroll = (on: Element, fingers = 1) => {
  const event = new Event('touchmove', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'touches', { value: Array(fingers).fill({}) });
  act(() => void on.dispatchEvent(event));
  return !event.defaultPrevented;
};
/** A press that has a finger, as a tap's click has. */
const tap = (button: Element) => fireEvent.click(button, { detail: 1 });
/** A finger that comes down on something and lifts, and the press that makes. */
const press = (button: Element) => {
  finger(button).up();
  tap(button);
};
const [up, down] = ['Increase', 'Decrease'].map(
  (way) => (what: string) => screen.getByRole('button', { name: `${way} ${what}` }),
) as [(what: string) => HTMLElement, (what: string) => HTMLElement];

/** docs/reports/knurl-dials.md. */
describe("Knurl's wheels under a finger", () => {
  beforeEach(() => {
    applyLook({ look: 'knurl' });
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('turn with it, a number at a time: down raises, as the number over the window comes in', () => {
    const { onCommit } = shown();
    turn('weight', 1);
    expect(says('weight')).toBe('190');
    turn('weight', -3);
    expect(says('weight')).toBe('175');
    turn('reps', -2);
    turn('rir', 1);
    expect([says('reps'), says('rir')]).toEqual(['4', '3']);
    expect(document.querySelector('[data-turning]')).toBeNull();
    tap(screen.getByTestId('log-set'));
    expect(onCommit).toHaveBeenCalledExactlyOnceWith({ weight: 175, reps: 4, rir: 3 });
  });

  it('go to the nearest number when it lets go slowly, wherever that is', () => {
    shown();
    for (const [part, to] of [
      [0.45, '185'],
      [0.55, '190'],
      [-0.45, '190'],
      [-0.55, '185'],
    ] as const) {
      turn('weight', part);
      expect(says('weight')).toBe(to);
      expect(passing('weight')).toBeNull();
    }
    // Half way, it is one of the two that is in the window.
    finger(wheel('weight').querySelector('.value')!).go(20, Infinity);
    pass(16);
    expect(passing('weight')).toBe('190');
  });

  it('run on after a flick, slowing down, and stop on a number the arrows reach too', () => {
    const { onChange } = shown();
    flick('weight', 96, 1500);
    const seen: number[] = [];
    while (passing('weight') !== null) {
      seen.push(((Number(passing('weight')) - 185) / 5) * 32 + off('weight'));
      pass(16);
    }
    // Three numbers with the finger, then many more by itself, each frame a little less far.
    const steps = seen.slice(1).map((at, index) => at - seen[index]!);
    expect(seen[1]!).toBeLessThan(5 * 32);
    expect(seen.at(-1)!).toBeGreaterThan(10 * 32);
    for (let index = 2; index < steps.length; index += 1)
      expect(steps[index]!).toBeLessThanOrEqual(steps[index - 1]! + 1);
    expect(seen.length * 16).toBeLessThan(1100);
    const stopped = Number(says('weight'));
    expect(stopped).toBeGreaterThan(185 + 10 * 5);
    expect(stopped % 5).toBe(0);
    // The screen behind is told once, when it has stopped, and not of every number that went by.
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ ...start, weight: stopped });
  });

  it('read every move of a fast screen, not one a frame', () => {
    shown();
    finger(wheel('weight').querySelector('.value')!).dart(36).up();
    pass(1500);
    expect(Number(says('weight'))).toBeGreaterThan(200);
  });

  it('turn their steel with them, and leave it there', () => {
    shown();
    const steel = () =>
      wheel('weight').querySelector<HTMLElement>('.drum')!.style.backgroundPosition;
    turn('weight', 2);
    expect(steel()).toBe('0px 64px, 50% 0px, 0px 64px');
    turn('weight', -1);
    expect(steel()).toBe('0px 32px, 50% 0px, 0px 32px');
  });

  it('keep to the limits and the weights the arrows keep to', () => {
    shown({ initial: { weight: 25, reps: 6, rir: 2 }, available: [20, 25, 30, 40] });
    flick('weight', 160, 4000);
    pass(1500);
    expect(says('weight')).toBe('40');
    turn('weight', -1);
    expect(says('weight')).toBe('30');
    flick('weight', -160, 4000);
    pass(1500);
    expect(says('weight')).toBe('20');
    flick('rir', 160, 4000);
    pass(1500);
    expect(says('rir')).toBe('10');
    for (const field of ['rir', 'reps'] as const) {
      flick(field, -160, 4000);
      pass(1500);
      expect(says(field)).toBe('0');
    }
  });

  it('give a little at an end, keep its number, and come back as soon as the finger does', () => {
    shown({ initial: { ...start, rir: 0 } });
    const hand = finger(wheel('rir').querySelector('.value')!).go(-300);
    pass(16);
    expect(passing('rir')).toBe('0');
    expect(off('rir')).toBeLessThan(-4);
    expect(off('rir')).toBeGreaterThan(-16);
    // One number back, and the wheel has it: not the nine it was pulled past the end first.
    hand.go(32 + 32);
    pass(200);
    expect(says('rir')).toBe('1');
    hand.up();
    pass(400);
    expect(says('rir')).toBe('1');
  });

  it('nudge their end and come back, but only stop there for who wants less motion', () => {
    /** How far past its end a wheel goes that is flicked at it. */
    const nudge = () => {
      const { unmount } = shown({ initial: { ...start, rir: 7 } });
      flick('rir', 60, 1500);
      let most = 0;
      while (passing('rir') !== null) {
        if (passing('rir') === '10') most = Math.max(most, off('rir'));
        pass(8);
      }
      expect(says('rir')).toBe('10');
      unmount();
      return most;
    };
    expect(nudge()).toBeGreaterThan(3);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(nudge()).toBeLessThan(0.5);
    vi.unstubAllGlobals();
  });

  it('stop under a finger, and that tap presses nothing', () => {
    shown();
    flick('weight', 96, 1500);
    pass(100);
    const hand = finger(up('weight by 5 lb'));
    const caught = passing('weight')!;
    pass(100);
    expect(passing('weight')).toBe(caught);
    hand.up();
    tap(up('weight by 5 lb'));
    pass(400);
    expect(says('weight')).toBe(caught);
    expect(Number(caught)).toBeGreaterThan(190);
    // Standing still, the arrow takes the next one.
    press(up('weight by 5 lb'));
    expect(says('weight')).toBe(String(Number(caught) + 5));
    // Held there, its number is told as any other that is held.
    flick('weight', -96, 1500);
    pass(100);
    finger(up('weight by 5 lb'));
    const held = passing('weight')!;
    pass(160);
    expect(says('weight')).toBe(held);
  });

  it('let the arrow have a tap as soon as their last number is in the window', () => {
    shown();
    finger(wheel('reps').querySelector('.value')!).go(numbers(1.3)).up();
    pass(8);
    expect(passing('reps')).toBe('7');
    press(up('reps'));
    expect(says('reps')).toBe('8');
  });

  it('leave a press that shakes a little to the arrow or the number under it, not a swipe', () => {
    shown();
    finger(up('reps')).go(3).up();
    expect(passing('reps')).toBeNull();
    finger(wheel('reps').querySelector('.drum')!).go(9, 600).up();
    pass(1000);
    expect(says('reps')).toBe('6');
    finger(up('reps')).go(9, 600).up();
    tap(up('reps'));
    pass(400);
    expect(says('reps')).toBe('7');
    // A swipe, and one that comes back to where it began; the browser may make a click of either.
    for (const [there, back] of [
      [12, 0],
      [60, -60],
    ] as const) {
      finger(up('reps')).go(there).go(back).up();
      tap(up('reps'));
      pass(400);
      expect(says('reps')).toBe('7');
    }
    // Or none, as Chrome: the next tap is one all the same.
    turn('reps', 1);
    press(down('reps'));
    expect(says('reps')).toBe('7');
    finger(screen.getByTestId('logger-reps')).go(-6).up();
    tap(screen.getByTestId('logger-reps'));
    expect(screen.getByRole('spinbutton', { name: 'Reps' })).toHaveValue(7);
  });

  it('are logged with the number in the window, turning or not', () => {
    const { onCommit } = shown();
    flick('weight', 96, 1500);
    pass(120);
    const seen = Number(passing('weight'));
    expect(seen).toBeGreaterThan(200);
    tap(screen.getByTestId('log-set'));
    expect(onCommit).toHaveBeenCalledExactlyOnceWith({ ...start, weight: seen });
    expect(says('weight')).toBe(String(seen));
    expect(passing('weight')).toBeNull();
    pass(1500);
    expect(says('weight')).toBe(String(seen));
  });

  it('are logged so even with a finger still on them, which turns nothing after', () => {
    const { onCommit } = shown();
    const hand = finger(wheel('reps').querySelector('.value')!).go(numbers(-1.6));
    tap(screen.getByTestId('log-set'));
    expect(onCommit).toHaveBeenCalledExactlyOnceWith({ ...start, reps: 4 });
    hand.go(-90).up();
    pass(1500);
    expect(says('reps')).toBe('4');
  });

  it('never make a skip of a tap on "Log set": the button says so first', () => {
    const { onCommit } = shown();
    const log = screen.getByTestId('log-set');
    flick('reps', -96, 1500);
    while (passing('reps') !== '0') pass(8);
    expect(log).toHaveTextContent('Log set');
    tap(log);
    expect(onCommit).not.toHaveBeenCalled();
    expect(says('reps')).toBe('0');
    expect(log).toHaveTextContent('Skip set');
    // Nor a set of a tap on "Skip set".
    const hand = finger(wheel('reps').querySelector('.value')!).go(numbers(5), 900);
    tap(log);
    expect(onCommit).not.toHaveBeenCalled();
    expect(log).toHaveTextContent('Log set');
    hand.up();
    tap(log);
    expect(onCommit).toHaveBeenCalledExactlyOnceWith({ ...start, reps: 5 });
  });

  it('take a step of the keyboard from the number in the window', () => {
    shown();
    flick('weight', 96, 1500);
    pass(120);
    const seen = Number(passing('weight'));
    fireEvent.click(down('weight by 5 lb'), { detail: 0 });
    expect(says('weight')).toBe(String(seen - 5));
    pass(1500);
    expect(says('weight')).toBe(String(seen - 5));
  });

  it('tell the screen a number that is held, so that its plates are drawn under the finger', () => {
    const { onChange } = shown();
    const hand = finger(wheel('weight').querySelector('.value')!).go(numbers(2), 400);
    expect(onChange).not.toHaveBeenCalled();
    pass(160);
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ ...start, weight: 195 });
    expect(passing('weight')).toBe('195');
    // The same turn goes on from there, and back past where it began.
    hand.go(-96).up();
    pass(400);
    expect(says('weight')).toBe('180');
  });

  it('go with a mouse that has left them, and not with its other button', () => {
    shown();
    finger(wheel('reps').querySelector('.value')!, 1, 2).go(numbers(2)).up();
    pass(400);
    expect(says('reps')).toBe('6');
    finger(wheel('reps').querySelector('.value')!).over(document.body).go(numbers(-2)).up();
    pass(400);
    expect(says('reps')).toBe('4');
  });

  it('go back to where they were when the phone takes the finger for itself', () => {
    const { onChange } = shown();
    const hand = finger(wheel('weight').querySelector('.value')!).go(numbers(3), 900);
    hand.taken();
    pass(400);
    expect(says('weight')).toBe('185');
    expect(onChange).not.toHaveBeenCalled();
    // Told meanwhile, or not.
    const second = finger(wheel('weight').querySelector('.value')!).go(numbers(1));
    pass(200);
    expect(says('weight')).toBe('190');
    second.taken();
    pass(400);
    expect(says('weight')).toBe('185');
    // A finger that only stopped it leaves it there.
    flick('weight', 96, 1500);
    pass(100);
    const third = finger(wheel('weight').querySelector('.value')!);
    const stopped = passing('weight')!;
    third.taken();
    pass(400);
    expect(says('weight')).toBe(stopped);
    expect(Number(stopped)).toBeGreaterThan(190);
  });

  it('are each their own: two turned at once both keep their number', () => {
    const { onCommit } = shown();
    const left = finger(wheel('weight').querySelector('.value')!, 1).go(numbers(1));
    const right = finger(wheel('rir').querySelector('.value')!, 2).go(numbers(-1));
    // A second finger on a wheel that has one turns nothing.
    finger(wheel('weight').querySelector('.value')!, 3).go(90).up();
    left.up();
    right.up();
    pass(400);
    // In the same instant, too, and so when it is Log that stops them.
    flick('reps', -40, 900, 1);
    flick('weight', 96, 1500, 2);
    pass(100);
    const seen = { weight: Number(passing('weight')), reps: Number(passing('reps')) };
    expect(seen.weight).toBeGreaterThan(200);
    expect(seen.reps).toBeLessThan(5);
    tap(screen.getByTestId('log-set'));
    expect(onCommit).toHaveBeenCalledExactlyOnceWith({ ...seen, rir: 1 });
  });

  it('listen to a first finger again after one that was never let go', () => {
    shown();
    finger(wheel('reps').querySelector('.value')!).go(numbers(1));
    turn('reps', 1);
    expect(says('reps')).toBe('8');
    // Even one that only taps: the wheel does not stay between two numbers.
    finger(wheel('reps').querySelector('.value')!).go(numbers(-0.7));
    finger(wheel('reps').querySelector('.value')!).up();
    pass(400);
    expect(says('reps')).toBe('7');
    expect(passing('reps')).toBeNull();
  });

  it('leave the finger to a page that is still moving', () => {
    shown();
    fireEvent.scroll(window);
    pass(100);
    fireEvent.scroll(window);
    pass(100);
    expect(wheel('weight').querySelector('.wheel')).toHaveAttribute('data-passing');
    turn('weight', 2);
    expect(says('weight')).toBe('185');
    pass(200);
    expect(wheel('weight').querySelector('.wheel')).not.toHaveAttribute('data-passing');
    turn('weight', 2);
    expect(says('weight')).toBe('195');
  });

  it('keep a swipe of theirs from the page, which Chrome would fling, and leave it two fingers', () => {
    shown();
    const number = wheel('weight').querySelector('.value')!;
    expect(mayScroll(number)).toBe(true);
    const hand = finger(number);
    expect(mayScroll(number)).toBe(false);
    hand.go(numbers(1));
    expect(mayScroll(number)).toBe(false);
    expect(mayScroll(number, 2)).toBe(true);
    hand.up();
    expect(mayScroll(number)).toBe(true);
    // The page has the finger that stops it.
    pass(400);
    fireEvent.scroll(window);
    finger(number);
    expect(mayScroll(number)).toBe(true);
  });

  it('stand still while their number is typed, and the others turn round it', () => {
    const { onCommit } = shown();
    tap(screen.getByTestId('logger-weight'));
    const typed = screen.getByRole('spinbutton', { name: 'Weight' });
    fireEvent.change(typed, { target: { value: '200' } });
    // The page is moved from there, as from any field.
    expect(wheel('weight').querySelector('.wheel')).not.toHaveAttribute('data-turns');
    expect(wheel('reps').querySelector('.wheel')).toHaveAttribute('data-turns');
    const hand = finger(typed).go(numbers(2), 400);
    expect(passing('weight')).toBeNull();
    expect(mayScroll(typed)).toBe(true);
    hand.up();
    pass(400);
    expect(typed).toHaveValue(200);
    turn('reps', -1);
    expect(typed).toBeInTheDocument();
    tap(screen.getByTestId('log-set'));
    expect(onCommit).toHaveBeenCalledExactlyOnceWith({ weight: 200, reps: 5, rir: 2 });
  });

  it('do not turn while the app is planning, and stop at the number in the window if it begins', () => {
    const { now } = shown({ disabled: true });
    turn('weight', 2);
    expect(says('weight')).toBe('185');
    now({ disabled: false });
    const hand = finger(wheel('weight').querySelector('.value')!).go(numbers(1.8));
    now({ disabled: true });
    expect(says('weight')).toBe('195');
    hand.go(90).up();
    pass(1500);
    expect(says('weight')).toBe('195');
    // Down before it began, and moved only after.
    now({ disabled: false });
    const early = finger(wheel('weight').querySelector('.value')!);
    now({ disabled: true });
    early.go(90).up();
    pass(1500);
    expect(says('weight')).toBe('195');
  });

  it('take the question about a slip back, and Keep logs no number the finger has left', () => {
    const question = (values: SetLoggerValues) =>
      values.reps > 50 ? { field: 'reps' as const, text: 'That many?' } : null;
    const { onCommit } = shown({ initial: { ...start, reps: 60 }, question });
    tap(screen.getByTestId('log-set'));
    expect(screen.getByTestId('slip-question')).toBeInTheDocument();
    pass(500);
    finger(wheel('reps').querySelector('.value')!).go(numbers(-2), 400);
    tap(screen.getByTestId('slip-keep'));
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.queryByTestId('slip-question')).toBeNull();
    expect(says('reps')).toBe('58');
  });

  it('give way to a hold that has run out: its seconds are what is shown, and logged', () => {
    const { now, onCommit } = shown({ hold: true, initial: { ...start, reps: 30 } });
    const hand = finger(wheel('reps').querySelector('.value')!).go(numbers(3));
    now({ hold: true, filled: { reps: 41, nonce: 'ran out' } });
    expect(says('reps')).toBe('41');
    expect(passing('reps')).toBeNull();
    hand.go(90).up();
    pass(1500);
    expect(says('reps')).toBe('41');
    tap(screen.getByTestId('log-set'));
    expect(onCommit).toHaveBeenCalledExactlyOnceWith({ weight: 185, reps: 41, rir: null });
  });

  it('turn for a reserve check too, the reps in all with them', () => {
    const { onCommit } = shown({ reserveCheck: { total: 9 } });
    turn('total', 2);
    turn('reps', 1);
    tap(screen.getByTestId('log-set'));
    expect(onCommit).toHaveBeenCalledExactlyOnceWith({
      weight: 185,
      reps: 7,
      rir: 2,
      reserveCheck: { total: 11 },
    });
  });

  it('take back what asks for the target once the weight has been turned, wherever to', () => {
    shown({ initial: { ...start, weight: 150 } });
    expect(screen.getByTestId('weight-hint')).toHaveAttribute('data-pulse', 'true');
    turn('weight', 1);
    expect(says('weight')).toBe('155');
    expect(screen.getByTestId('weight-hint')).not.toHaveAttribute('data-pulse');
  });

  it('go on from no weight yet as the arrow does, and back to none', () => {
    const { onCommit } = shown({ initial: { ...start, weight: null } });
    expect(says('weight')).toBe('—');
    const hand = finger(wheel('weight').querySelector('.value')!).go(numbers(1));
    pass(200);
    expect(says('weight')).toBe('190');
    hand.go(-32).up();
    pass(400);
    expect(says('weight')).toBe('—');
    tap(screen.getByTestId('log-set'));
    expect(onCommit).toHaveBeenCalledExactlyOnceWith({ ...start, weight: null });
  });

  it('say nothing more once they are gone', () => {
    const { onChange, unmount } = shown();
    flick('weight', 96, 1500);
    const hand = finger(wheel('reps').querySelector('.value')!, 2).go(numbers(1), 900);
    hand.over(document.body);
    unmount();
    hand.go(40, 900);
    pass(1500);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('are heard at rest: the strip that rolls is for the eye alone', () => {
    shown();
    expect(wheel('weight').querySelector('.reel')).toHaveAttribute('aria-hidden', 'true');
    finger(wheel('weight').querySelector('.value')!).go(numbers(1), 400);
    expect(passing('weight')).toBe('190');
    expect(screen.getByRole('button', { name: 'Weight, 185. Tap to type' })).toBeInTheDocument();
  });
});

it('Classic has its arrows and no wheel, and a finger there turns nothing', () => {
  applyLook({ look: 'classic' });
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  shown();
  expect(document.querySelector('.wheel, .reel, .drum, [data-wheel]')).toBeNull();
  finger(screen.getByTestId('logger-weight')).go(200).up();
  pass(1500);
  expect(says('weight')).toBe('185');
});
