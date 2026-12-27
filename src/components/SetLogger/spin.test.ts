import { describe, expect, it } from 'vitest';
import { FASTEST, give, letGo, numbersFrom, SLOWEST, speedOf, type Next, type Run } from './spin';

/** docs/research/knurl-dials.md: how a wheel turns under a finger, and runs on. */

const byFive: Next = (from, by) => Math.max(0, (from ?? 0) + 5 * by);
const endless = (place: number) => place;
/** A wheel with so many numbers over the one it starts from, and under it. */
const between = (under: number, over: number) => (place: number) =>
  Math.max(-under, Math.min(over, place));
const flicks = [0.0065, 0.01, 0.02, 0.04, 0.08, FASTEST];
/** Every millisecond of a run. */
const film = (run: Run) => Array.from({ length: Math.ceil(run.ms) + 1 }, (_, time) => run.at(time));

describe('the numbers on a wheel', () => {
  it('are where the arrows go, tap by tap, either way', () => {
    const { at, reach } = numbersFrom(45, byFive);
    expect([-2, -1, 0, 1, 2, 30].map(at)).toEqual([35, 40, 45, 50, 55, 195]);
    expect(reach(200)).toBe(200);
  });

  it('end where the arrows do, and there is nothing past that', () => {
    const { at, reach } = numbersFrom(10, byFive);
    expect(at(-2)).toBe(0);
    expect(at(-3)).toBeUndefined();
    expect([reach(-2), reach(-3), reach(-40)]).toEqual([-2, -2, -2]);
    const only = numbersFrom(8, () => 8);
    expect([only.reach(1), only.reach(-1), only.at(1)]).toEqual([0, 0, undefined]);
  });

  it('are the weights a place has, however far apart, and go on from none yet', () => {
    const rack = [20, 25, 30, 40];
    const next: Next = (from, by) =>
      by > 0
        ? (rack.find((weight) => weight > (from ?? 0)) ?? 40)
        : ([...rack].reverse().find((weight) => weight < (from ?? 0)) ?? 20);
    const { at, reach } = numbersFrom(25, next);
    expect([-1, 0, 1, 2, 3].map(at)).toEqual([20, 25, 30, 40, undefined]);
    expect([reach(9), reach(-9)]).toEqual([2, -1]);
    const none = numbersFrom(null, next);
    expect([0, 1, 2].map(none.at)).toEqual([null, 20, 25]);
  });
});

describe('the speed a finger lets go with', () => {
  /** A finger at a steady speed, told every 8 ms. */
  const steady = (speed: number, from = 0, moves = 12) =>
    Array.from({ length: moves }, (_, move) => ({ at: speed * move * 8, time: from + move * 8 }));

  it('is that of its last moves, either way', () => {
    expect(speedOf(steady(0.03), 90)).toBeCloseTo(0.03, 6);
    expect(speedOf(steady(-0.03), 90)).toBeCloseTo(-0.03, 6);
    // A slow start is long past by the time it is let go.
    const late = [{ at: -5, time: -400 }, { at: -4, time: -380 }, ...steady(0.03)];
    expect(speedOf(late, 90)).toBeCloseTo(0.03, 6);
    // So is one that never stopped on the way.
    const slow = Array.from({ length: 40 }, (_, move) => ({ at: 0, time: (move - 40) * 8 }));
    expect(speedOf([...slow, ...steady(0.03, 0, 14)], 106)).toBeCloseTo(0.03, 6);
  });

  it('is none for a finger that has stopped, or has only just come', () => {
    expect(speedOf(steady(0.03), 88 + 41)).toBe(0);
    expect(speedOf(steady(0.03, 0, 1), 4)).toBe(0);
    expect(speedOf([], 4)).toBe(0);
    // Fast, then held, then a last small move as it lifts: what counts is the small move.
    const held = [...steady(0.1), { at: 8.8, time: 200 }, { at: 8.8, time: 208 }];
    expect(speedOf(held, 210)).toBe(0);
  });

  it('is never more than a wheel takes', () => {
    expect(speedOf(steady(3), 90)).toBe(FASTEST);
    expect(speedOf(steady(-3), 90)).toBe(-FASTEST);
  });
});

describe('a wheel let go', () => {
  it('goes to the nearest number when it was let go slowly', () => {
    for (const speed of [0, SLOWEST - 0.0001, 0.0001 - SLOWEST]) {
      expect(
        [0.2, 0.49, 0.51, 1.4, -0.49, -0.51].map((at) => letGo(at, speed, endless).to),
      ).toEqual([0, 0, 1, 1, 0, -1].map((to) => to || expect.closeTo(0)));
    }
  });

  it('starts where it was, as fast as it was, and ends on a number', () => {
    for (const speed of [SLOWEST, ...flicks].flatMap((fast) => [fast, -fast])) {
      for (let from = -0.5; from <= 0.5; from += 0.1) {
        const run = letGo(from, speed, endless);
        expect(run.at(0)).toBeCloseTo(from, 9);
        expect((run.at(1) - run.at(0)) / speed).toBeGreaterThan(0.93);
        expect((run.at(1) - run.at(0)) / speed).toBeLessThan(1.01);
        expect(Number.isInteger(run.to)).toBe(true);
        expect(Math.abs(run.at(run.ms) - run.to)).toBeLessThan(0.005);
      }
    }
  });

  it('only ever slows, and neither turns back nor swings past its number', () => {
    // From two numbers on: a flick that has less left is drawn into the window.
    for (const speed of [0.015, 0.02, 0.04, 0.08, FASTEST]) {
      for (let from = -0.5; from <= 0.5; from += 0.1) {
        const run = letGo(from, speed, endless);
        const steps = film(run)
          .map((at, time, all) => (time === 0 ? 0 : at - all[time - 1]!))
          .slice(1, -1);
        expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
        expect(steps.every((step, time) => time === 0 || step <= steps[time - 1]! + 1e-9)).toBe(
          true,
        );
        expect(Math.max(...film(run))).toBeLessThanOrEqual(run.to + 1e-9);
      }
    }
  });

  it('runs further the faster it is flicked, and never for long', () => {
    const far = flicks.map((speed) => letGo(0, speed, endless).to);
    expect(far).toEqual([...far].sort((a, b) => a - b));
    // A light flick a few numbers on, a hard one a few dozen.
    expect(letGo(0, 0.02, endless).to).toBe(3);
    expect(letGo(0, FASTEST, endless).to).toBeGreaterThan(30);
    for (const speed of flicks) expect(letGo(0, speed, endless).ms).toBeLessThan(1100);
  });

  it('stops where it would have by itself, give or take half a number', () => {
    // The mean of many starts is where the wheel runs with nothing drawing it to a number.
    for (const speed of flicks) {
      const ends = Array.from({ length: 100 }, (_, part) => {
        const from = part / 100;
        return letGo(from, speed, endless).to - from;
      });
      const free = ends.reduce((sum, end) => sum + end, 0) / ends.length;
      for (const end of ends) expect(Math.abs(end - free)).toBeLessThan(0.52);
    }
  });

  it('is stopped by its end, with a nudge that never shows another number', () => {
    for (const speed of [0.03, FASTEST]) {
      for (const way of [1, -1]) {
        const run = letGo(0.1, speed * way, between(4, 4));
        expect(run.to).toBe(4 * way);
        const past = film(run).map((at) => (at - run.to) * way);
        expect(Math.max(...past)).toBeGreaterThan(0.1);
        expect(Math.max(...past)).toBeLessThan(0.3);
        expect(Math.abs(past.at(-1)!)).toBeLessThan(0.005);
        // For a lifter who wants things still it only stops.
        const calm = letGo(0.1, speed * way, between(4, 4), false);
        expect(Math.max(...film(calm).map((at) => (at - calm.to) * way))).toBeLessThan(0.001);
        expect(calm.at(calm.ms)).toBeCloseTo(4 * way, 6);
      }
    }
  });

  it('comes back from past its end, whichever way it was flicked', () => {
    for (const speed of [0, 0.05, FASTEST]) {
      const run = letGo(2.3, speed, between(0, 2));
      expect(run.to).toBe(2);
      expect(Math.max(...film(run))).toBeLessThanOrEqual(2.3 + 1e-9);
      expect(run.at(8)).toBeGreaterThan(2.2);
    }
    expect(letGo(2.3, -0.02, between(5, 2)).to).toBeLessThan(1);
    // However far that is, and at either end.
    const back = film(letGo(-2.7, 0, between(2, 0)));
    expect([back[0], back.at(-1)]).toEqual([-2.7, expect.closeTo(-2, 1)]);
    expect(back[20]).toBeLessThan(-2.4);
  });

  it('stays on the only number it has', () => {
    for (const speed of [0, 0.05, -FASTEST]) expect(letGo(0, speed, () => 0).to).toBe(0);
  });
});

describe('a wheel at its end', () => {
  it('gives a little with the finger, and keeps its number in the window', () => {
    expect(give(0)).toBe(0);
    expect(give(1)).toBeGreaterThan(0.15);
    expect(give(1)).toBeGreaterThan(give(0.5));
    expect(give(-1)).toBe(-give(1));
    for (const past of [1, 5, 1000]) expect(give(past)).toBeLessThan(0.5);
  });
});
