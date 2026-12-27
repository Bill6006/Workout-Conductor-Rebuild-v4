import { describe, expect, it } from 'vitest';
import { requireExercise } from '../../catalog/exercises/catalog';
import { MUSCLE_IDS, type MuscleId } from '../../catalog/muscles/muscles';
import { addLocalDays } from '../../core/time/localDate';
import { GYM, lifter, plannedWeeks } from '../../test/physiqueWeeks';
import { PHYSIQUE_PRESETS } from '../volume/physique';
import type { WeeklyVolume } from '../volume/weeklyVolume';
import type { GeneratedWorkout, PlaceGiven } from '../workout/types';
import { generateWorkout, type GenerationConstraints } from './generate';
import { REFUSALS, type PlaceContext, type Refusal } from './physiquePlace';
import { STILL, whyStill } from './physiqueStill';

/**
 * Why the Physique Goal changed nothing of a day (docs/research/physique-clarity.md), reason by reason,
 * on days made by hand: what the week asks of the day first, then whether a lift can give, then what
 * stopped each change that was built.
 */

const each = <T>(value: T) =>
  Object.fromEntries(MUSCLE_IDS.map((muscle) => [muscle, value])) as Record<MuscleId, T>;
/** Every muscle far past its ten sets a week, but for those named. */
const weekWith = (sets: Partial<Record<MuscleId, number>> = {}): WeeklyVolume => ({
  ...each({ direct: 30, indirect: 0 }),
  ...Object.fromEntries(
    Object.entries(sets).map(([muscle, direct]) => [muscle, { direct, indirect: 0 }]),
  ),
});
const planOf = (lifts: Record<string, number>): GeneratedWorkout =>
  ({
    blocks: Object.entries(lifts).map(([exerciseId, sets], slot) => ({
      id: `b${slot}`,
      kind: 'straight',
      entries: [
        {
          id: `e${slot}`,
          exerciseId,
          slot,
          role: requireExercise(exerciseId).compound ? 'primary-hypertrophy' : 'isolation',
          sets: Array.from({ length: sets }, () => ({ kind: 'working' })),
        },
      ],
    })),
  }) as unknown as GeneratedWorkout;

const LEGS: ReadonlySet<MuscleId> = new Set([
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'abs',
  'obliques',
  'lower-back',
]);
const UPPER = { 'barbell-bench-press': 4, 'lat-pulldown': 3, 'cable-triceps-pushdown': 3 };
const LEG_DAY = { 'back-squat': 4, 'leg-curl': 3, 'standing-calf-raise': 3 };

const why = (
  lifts: Record<string, number>,
  rest: Partial<PlaceContext> = {},
  refused: { why: Refusal; for: MuscleId }[] = [],
) =>
  whyStill(
    {
      carry: { 'side-delts': 4 },
      targets: each(10),
      weeks: [weekWith()],
      keeps: (muscle) => LEGS.has(muscle),
      plan: planOf(lifts),
      goals: planOf(lifts),
      build: () => planOf(lifts),
      exerciseOf: requireExercise,
      emphasis: PHYSIQUE_PRESETS['v-taper'],
      isolatedLately: () => true,
      isolates: () => true,
      held: () => false,
      closed: false,
      chosen: () => false,
      ownCount: () => false,
      keptFew: () => false,
      kept: () => false,
      begun: false,
      tooSoon: () => new Set(),
      ...rest,
    },
    refused.map((one) => ({ why: one.why, place: { for: one.for } as PlaceGiven })),
  );

describe('why the Physique Goal changed nothing of a day', () => {
  it('is a day held back, before anything else', () => {
    expect(why(UPPER, { closed: true, carry: {} })).toEqual({ why: 'easy' });
  });

  it('is that the week asks nothing more of today for the muscles it names', () => {
    // The chest is owed three sets, and the V-taper does not name it.
    expect(why(UPPER, { carry: { chest: 3 } })).toEqual({ why: 'covered' });
    // The lats have today's three, and half a set is no set.
    expect(why(UPPER, { carry: { lats: 3.5 } })).toEqual({ why: 'covered' });
  });

  it('is that those it asks for are still recovering, and names them', () => {
    const carry = { 'side-delts': 4, lats: 6 };
    expect(why(UPPER, { carry, held: () => true })).toEqual({
      why: 'resting',
      muscles: ['side-delts', 'lats'],
    });
    // Whatever the day has to give.
    expect(why({ 'barbell-bench-press': 4 }, { carry, held: () => true })).toEqual({
      why: 'resting',
      muscles: ['side-delts', 'lats'],
    });
    // One of them is open: what stopped the change built for it is the reason.
    const held = (muscle: MuscleId) => muscle === 'lats';
    expect(why(UPPER, { carry, held }, [{ why: 'time', for: 'side-delts' }])).toEqual({
      why: 'time',
      muscles: ['side-delts'],
    });
  });

  it('is a day of main lifts alone', () => {
    expect(why({ 'barbell-bench-press': 4, 'lat-pulldown': 3 })).toEqual({ why: 'main' });
  });

  it('is a day whose smaller lifts are for the legs and the core', () => {
    expect(why(LEG_DAY)).toEqual({ why: 'legs' });
  });

  it('is that the day works its own muscles already, where legs are what it builds', () => {
    const lower = { emphasis: PHYSIQUE_PRESETS['lower-body'] };
    expect(why(LEG_DAY, { ...lower, carry: { hamstrings: 8, calves: 6 } })).toEqual({
      why: 'theirs',
    });
    // The calves are owed sets too, and nothing in the day is for them.
    const noCalves = { 'back-squat': 4, 'leg-curl': 3 };
    expect(why(noCalves, { ...lower, carry: { hamstrings: 8, calves: 6 } })).toEqual({
      why: 'legs',
    });
  });

  it('is that the smaller lifts are for muscles that need their sets, and names those', () => {
    const rear = { 'barbell-bench-press': 4, 'rear-delt-fly': 3 };
    const { why: reason, muscles } = why(rear, { weeks: [weekWith({ 'rear-delts': 8 })] });
    expect(reason).toBe('needed');
    expect(muscles).toContain('rear-delts');
    // The triceps are the V-taper's own.
    expect(why(UPPER, { weeks: [weekWith({ triceps: 2 })] })).toEqual({ why: 'theirs' });
  });

  it('is that the lifts with sets to spare are the lifter’s own, or the workout is under way', () => {
    expect(why(UPPER, { chosen: () => true })).toEqual({ why: 'yours' });
    expect(why(UPPER, { begun: true })).toEqual({ why: 'begun' });
  });

  it('is what stopped the change that came nearest, of those built', () => {
    const one = (reason: Refusal) => ({ why: reason, for: 'side-delts' as const });
    // Each is asked in turn: the last of them passed all the others.
    for (const [index, reason] of REFUSALS.entries()) {
      const { why: said, muscles } = why(UPPER, {}, REFUSALS.slice(0, index + 1).map(one));
      expect(said).toBe(reason);
      // Another muscle would go short, which is not this one's doing.
      expect(muscles).toEqual(reason === 'short' ? undefined : ['side-delts']);
    }
  });

  it('is, with nothing to build, that its lifts take no more or that too little is owed', () => {
    const raise = { ...UPPER, 'cable-lateral-raise': 3 };
    expect(why(raise)).toEqual({ why: 'full', muscles: ['side-delts'] });
    const few = { 'side-delts': 1 };
    expect(why(UPPER, { carry: few })).toEqual({ why: 'few', muscles: ['side-delts'] });
    // The lats are owed more, and rest: they are what the day waits for.
    const held = (muscle: MuscleId) => muscle === 'lats';
    expect(why(UPPER, { carry: { ...few, lats: 8 }, held })).toEqual({
      why: 'resting',
      muscles: ['lats'],
    });
  });

  it('is of the day itself where the week asks nothing of it', () => {
    const profile = lifter({ physique: { goal: 'v-taper' } });
    const { days, history } = plannedWeeks(profile, 1);
    const read = (day: number, constraints: GenerationConstraints = {}) =>
      generateWorkout({
        profile,
        location: GYM,
        history,
        now: addLocalDays(days[0]!.now, 7 + day),
        duration: 'default',
        constraints,
      }).physiqueStill;
    // Monday, a day of the plan; the same made easier; and Wednesday, a full session off the plan.
    expect(read(0)).toEqual({ why: 'covered' });
    expect(read(0, { adjust: { sets: -1, rir: 0, restFactor: 1 } })).toEqual({ why: 'easy' });
    expect(read(2)).toEqual({ why: 'outside' });
  });

  it('is always one of the reasons there are words for', () => {
    expect(new Set(STILL).size).toBe(STILL.length);
    for (const reason of REFUSALS) expect(STILL).toContain(reason);
  });
});
