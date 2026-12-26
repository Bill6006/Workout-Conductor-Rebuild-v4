import { beforeEach, describe, expect, it } from 'vitest';
import { requireExercise } from '../../catalog/exercises/catalog';
import { RECORD_NOW } from '../../test/records';
import { GYM, lifter, onDays } from '../../test/physiqueWeeks';
import { allEntries, givenOn, markGiven, type WorkoutEntry } from '../workout/types';
import { generateWorkout } from './generate';
import { giveAsked, giveSet, type GiveContext } from './setGiven';

/**
 * A set more on a lift of the day (docs/research/adaptive-learning.md, Your own changes): into the
 * minutes there are, from a lift that can spare one, or, asked for by the lifter or taken from the
 * coach, a few minutes over a usual day. A minute a set here, on a plan of the generator's.
 */

const base = generateWorkout({
  profile: onDays(lifter(), ['mon', 'tue', 'thu', 'fri']),
  location: GYM,
  history: [],
  now: RECORD_NOW,
  duration: 'default',
});

let blocks: typeof base.blocks;
beforeEach(() => {
  blocks = structuredClone(base.blocks);
});

const working = (entry: WorkoutEntry) => entry.sets.filter((set) => set.kind === 'working').length;
const total = () => allEntries(blocks).reduce((sum, entry) => sum + working(entry), 0);
const counts = () => Object.fromEntries(allEntries(blocks).map((one) => [one.id, working(one)]));
/** An isolation lift that gets the set, and those that could give one. */
const taker = () => allEntries(blocks).find((entry) => entry.role === 'isolation')!;

const context = (over: Partial<GiveContext> = {}): Omit<GiveContext, 'fits'> => ({
  blocks,
  exerciseOf: requireExercise,
  untouchable: () => false,
  spares: () => false,
  isDone: () => false,
  value: () => 0,
  sync: () => {},
  ...over,
});
/** A day with `room` minutes left, that may run `over` by as many. */
const day = (room: number, over = 0) => {
  const length = total() + room;
  return { minutes: total, length, over };
};
const spared = { spares: () => true };

describe('a set asked for on a lift', () => {
  it('goes into the minutes the day has, marked with whom it is for, and no lift gives one', () => {
    const lift = taker();
    const before = counts();
    expect(giveAsked(context(spared), lift, 'own', day(1))).toBe(true);
    expect(counts()).toEqual({ ...before, [lift.id]: before[lift.id]! + 1 });
    expect(givenOn(lift)).toEqual({ own: 1, coach: 0, week: 0 });
    expect(lift.carried).toBe(1);
    expect(allEntries(blocks).some((entry) => entry.gave)).toBe(false);
    // Each has its own count, and they add up.
    expect(giveAsked(context(), lift, 'coach', day(1))).toBe(true);
    expect(givenOn(lift)).toEqual({ own: 1, coach: 1, week: 0 });
    expect(lift.carried).toBe(2);
    // Like the last of the lift's own, its number the next.
    const sets = lift.sets.filter((set) => set.kind === 'working');
    expect(sets.at(-1)).toMatchObject({ targetReps: sets[0]!.targetReps, kind: 'working' });
    expect(new Set(lift.sets.map((set) => set.index)).size).toBe(lift.sets.length);
  });

  it('comes from a lift that can spare one where the day has no minute, and both say so', () => {
    const lift = taker();
    const before = total();
    expect(giveAsked(context(spared), lift, 'coach', day(0, 5))).toBe(true);
    const from = allEntries(blocks).find((entry) => entry.gave)!;
    expect(from.id).not.toBe(lift.id);
    expect(from.role).toBe('isolation');
    const [muscle] = requireExercise(lift.exerciseId).primaryMuscles;
    expect(from.gave).toEqual({ to: lift.id, for: muscle, by: 'coach' });
    expect(lift.carriedFrom).toEqual([from.id]);
    expect(total()).toBe(before);
  });

  it('never comes from one whose muscles need it, and runs over by no more than the day lets it', () => {
    const lift = taker();
    const before = structuredClone(blocks);
    expect(giveAsked(context(), lift, 'own', day(0))).toBe(false);
    expect(giveAsked(context(), lift, 'coach', day(0))).toBe(false);
    expect(blocks).toEqual(before);
    // A minute over, and no more.
    const time = day(0, 1);
    expect(giveAsked(context(), lift, 'coach', time)).toBe(true);
    expect(allEntries(blocks).some((entry) => entry.gave)).toBe(false);
    expect(giveAsked(context(), lift, 'own', time)).toBe(false);
    expect(givenOn(lift)).toEqual({ own: 0, coach: 1, week: 0 });
  });

  it('takes first the set the week’s need had put on the lift that gives', () => {
    const lift = taker();
    const other = allEntries(blocks).find((entry) => entry.role === 'isolation' && entry !== lift)!;
    other.sets = [...other.sets, { ...other.sets.at(-1)!, index: 99 }];
    markGiven(other, { own: 0, coach: 0, week: 1 });
    const only = { ...spared, untouchable: (entry: WorkoutEntry) => entry !== other };
    expect(giveAsked(context(only), lift, 'own', day(0))).toBe(true);
    expect(givenOn(other).week).toBe(0);
    expect(other.gave?.by).toBe('own');
  });
});

describe('a set the app gives by itself', () => {
  it('is none where the day has no minute and may move none', () => {
    const lift = taker();
    const before = structuredClone(blocks);
    const full = { ...context(spared), fits: () => total() <= allSets };
    const allSets = total();
    expect(giveSet(full, lift, false)).toBeNull();
    expect(blocks).toEqual(before);
    expect(giveSet(full, lift, true)?.from).toBeDefined();
  });
});
