/**
 * How a number wheel turns under a finger and runs on once it is let go
 * (docs/research/knurl-dials.md). A place on the wheel is counted in numbers: 0 is the one it
 * started from, 1 the one over it, 1.5 half way on to the next. Speeds are numbers a millisecond.
 */

/** The number one step on from another; the same one again where the wheel ends. */
export type Next = (from: number | null, by: 1 | -1) => number;

export interface Numbers {
  /** The number at a place, or undefined past an end. */
  at: (place: number) => number | null | undefined;
  /** The place itself, or the last one there is on the way to it. */
  reach: (place: number) => number;
}

/** The numbers on a wheel, worked out as it comes to them: where the arrows would go, tap by tap. */
export function numbersFrom(origin: number | null, next: Next): Numbers {
  const over: number[] = [];
  const under: number[] = [];
  const reach = (place: number): number => {
    const by = place < 0 ? -1 : 1;
    const side = place < 0 ? under : over;
    const far = Math.abs(place);
    while (side.length < far) {
      const from = side.length > 0 ? side[side.length - 1]! : origin;
      const to = next(from, by);
      if (to === from) break;
      side.push(to);
    }
    return by * Math.min(side.length, far) || 0;
  };
  return {
    reach,
    at: (place) => {
      if (place === 0) return origin;
      if (reach(place) !== place) return undefined;
      return (place < 0 ? under : over)[Math.abs(place) - 1];
    },
  };
}

/** Where a finger was, in numbers, and when. */
export interface Sample {
  at: number;
  time: number;
}

/** A finger is as fast as over its last tenth of a second... */
const HORIZON_MS = 100;
/** ... and has stopped once it says nothing for this long, as Android has it. */
const STOPPED_MS = 40;
/** Slower than this it has put the wheel where it wants it: six numbers a second. */
export const SLOWEST = 0.006;
/** No flick counts for more: 120 numbers a second. */
export const FASTEST = 0.12;

/** How fast a finger lets go: the slope of its last moves. */
export function speedOf(trail: readonly Sample[], lifted: number): number {
  let after = lifted;
  const recent: Sample[] = [];
  for (let index = trail.length - 1; index >= 0; index -= 1) {
    const sample = trail[index]!;
    // Before a stop it was going somewhere else.
    if (after - sample.time > STOPPED_MS || lifted - sample.time > HORIZON_MS) break;
    recent.push(sample);
    after = sample.time;
  }
  const middle = (of: (sample: Sample) => number) =>
    recent.reduce((sum, sample) => sum + of(sample), 0) / recent.length;
  const time = middle((sample) => sample.time);
  const at = middle((sample) => sample.at);
  const along = recent.reduce((sum, one) => sum + (one.time - time) * (one.at - at), 0);
  const across = recent.reduce((sum, one) => sum + (one.time - time) ** 2, 0);
  const speed = across > 0 ? along / across : 0;
  return Math.max(-FASTEST, Math.min(FASTEST, speed));
}

/** A steel wheel slows in two ways: the faster it turns the more, over this time... */
const GLIDE_MS = 400;
/** ... and by the rub of its bearing, always the same, so that it stops and does not creep. */
const RUB = 0.00003;
/** A number is drawn into the window over this time, and is there after seven times as long. */
const SETTLE_MS = 50;
const SETTLED_MS = SETTLE_MS * 7;
/** What is left of a run as it meets the wheel's end: a nudge of a fifth of a number, and back. */
const BOUNCE = 0.012;

export interface Run {
  /** The place it ends on: a whole one. */
  to: number;
  /** How long it takes. */
  ms: number;
  /** Where it is after so many milliseconds. */
  at: (time: number) => number;
}

/**
 * How far a wheel let go at a speed has run after a time, where it takes `long` (in GLIDE_MS) to
 * stop: the rub that makes it take so long is part of the sum.
 */
const glided = (speed: number, long: number, time: number): number => {
  const part = Math.min(time / GLIDE_MS, long);
  const whole = Math.expm1(long);
  return (GLIDE_MS * speed * ((whole + 1) * -Math.expm1(-part) - part)) / whole;
};

/** The point between two at which a rising sum comes to `goal`. */
function meet(low: number, high: number, goal: number, sum: (point: number) => number): number {
  let [from, to] = [low, high];
  for (let turn = 0; turn < 40; turn += 1) {
    const middle = (from + to) / 2;
    if (sum(middle) < goal) from = middle;
    else to = middle;
  }
  return to;
}

/** Drawn to a number, as a notch draws a wheel in: from a stop it never swings past. */
export function settle(from: number, to: number, speed = 0): Run {
  const left = to - from;
  const pull = left / SETTLE_MS - speed;
  return {
    to,
    ms: SETTLED_MS,
    at: (time) => to - (left + pull * time) * Math.exp(-time / SETTLE_MS),
  };
}

/**
 * The run of a wheel that is let go. A slow one goes to the number nearest the window. A flicked one
 * turns on as fast as it was let go, slows as steel does, and stops on the number nearest to where
 * it would have stopped by itself: its bearing rubs a shade more or less, so it neither jumps nor
 * creeps on the way. One that comes to the wheel's end stops there, with a small nudge (`bounces`).
 */
export function letGo(
  from: number,
  speed: number,
  reach: (place: number) => number,
  bounces = true,
): Run {
  const way = speed < 0 ? -1 : 1;
  const fast = Math.abs(speed) < SLOWEST ? 0 : Math.abs(speed);
  const long = Math.log1p(fast / (RUB * GLIDE_MS));
  const free = fast > 0 ? glided(fast, long, Infinity) : 0;
  const wanted = Math.round(from + way * free);
  const to = reach(wanted);
  const left = (to - from) * way;
  if (to !== wanted) {
    if (left <= 0 || free === 0) return settle(from, to);
    const hit = meet(0, long * GLIDE_MS, left, (time) => glided(fast, long, time));
    const nudge = bounces ? BOUNCE : 0;
    return {
      to,
      ms: hit + (bounces ? SETTLED_MS : 0),
      at: (time) => {
        if (time < hit) return from + way * glided(fast, long, time);
        const past = time - hit;
        return to + way * nudge * past * Math.exp(-past / SETTLE_MS);
      },
    };
  }
  if (free === 0 || left < free / 2) return settle(from, to, way * fast);
  const fitted = meet(0, 20, left, (time) => glided(fast, Math.max(time, 1e-6), Infinity));
  return {
    to,
    ms: fitted * GLIDE_MS,
    at: (time) => from + way * glided(fast, fitted, time),
  };
}

/** The most a wheel gives past its end: less than half a number, so the window keeps its own. */
const GIVE = 0.42;

/** How far a wheel at its end goes with a finger that pulls it on. */
export function give(past: number): number {
  const pull = Math.abs(past) / 2;
  return Math.sign(past) * ((pull * GIVE) / (pull + GIVE));
}
