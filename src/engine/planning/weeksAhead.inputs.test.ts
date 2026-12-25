import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getExercise } from '../../catalog/exercises/catalog';
import { addLocalDays } from '../../core/time/localDate';
import { GYM, lifter, plannedWeeks, withPhysiqueGoal } from '../../test/physiqueWeeks';
import { emptyMaxes } from '../progression/maxes';
import { allEntries, type GeneratedWorkout } from '../workout/types';
import type { GenerationInput } from '../workoutGenerator/generate';
import { createFocus } from './focus';
import type { LastingSwap } from './lastingSwaps';
import { readsDeload, setsAhead, type WeeksAheadInput } from './weeksAhead';

/**
 * What each day of the weeks ahead is planned from (`setsAhead`): all the lifter set, as the plan of
 * the day itself is. The numbers it gives are in weeksAhead.test.ts. Synthetic data.
 */

const run = vi.hoisted(() => ({
  plans: [] as { input: GenerationInput; workout: GeneratedWorkout }[],
}));
vi.mock('../workoutGenerator/generate', async (original) => {
  const own = await original<typeof import('../workoutGenerator/generate')>();
  const generateWorkout = (input: GenerationInput) => {
    const workout = own.generateWorkout(input);
    // The day's own plan reads the lifter's maxes; the week's need and the split's order do not.
    if ('maxes' in input) run.plans.push({ input, workout });
    return workout;
  };
  return { ...own, generateWorkout };
});

const profile = withPhysiqueGoal(lifter(), 'v-taper');
const { now } = plannedWeeks(profile, 1).days[0]!;
const plansWith = (more: Partial<WeeksAheadInput>) => {
  const steps = setsAhead({ profile, location: GYM, history: [], now, ...more }, 1);
  while (!steps.next().done);
  return run.plans;
};

describe('each day of the weeks ahead is planned', () => {
  beforeEach(() => {
    run.plans = [];
  });

  it('at the lifter’s place and usual length, with their maxes, the week’s need and its order', () => {
    const maxes = emptyMaxes();
    const plans = plansWith({ maxes });
    expect(plans).toHaveLength(8);
    for (const { input } of plans) {
      expect(input.location).toBe(GYM);
      expect(input.duration).toBe('default');
      expect(input.maxes).toBe(maxes);
      expect(input.constraints?.focusMuscle).toBeUndefined();
      expect(input.constraints?.swaps).toBeUndefined();
    }
    expect(plans.some(({ input }) => input.constraints?.carry !== undefined)).toBe(true);
  });

  it('with the lasting swaps, each until it ends', () => {
    const swap = (from: string, to: string, days: number): LastingSwap => ({
      from,
      to,
      setAt: now,
      until: addLocalDays(now, days),
    });
    const long = swap('chin-up', 'pull-up', 28);
    const short = swap('cable-triceps-pushdown', 'skull-crusher', 3);
    const plans = plansWith({ swaps: [long, short] });
    expect(plans.map(({ input }) => input.constraints?.swaps?.length)).toEqual([
      2, 2, 1, 1, 1, 1, 1, 1,
    ]);
    expect(plans.at(-1)!.input.constraints?.swaps).toEqual([long]);
  });

  it('as the store plans a deload week: lighter, with no need carried, in the rotation’s order', () => {
    const deload = { startsAt: addLocalDays(now, 7), endsAt: addLocalDays(now, 14) };
    const own = plansWith({});
    run.plans = [];
    const plans = plansWith({ deload });
    const inIt = (at: string) => at >= deload.startsAt && at < deload.endsAt;
    expect(plans.some(({ input }) => inIt(input.now))).toBe(true);
    for (const { input } of plans) {
      expect(input.constraints?.deload, input.now).toEqual(inIt(input.now) ? deload : undefined);
      if (!inIt(input.now)) continue;
      expect(input.constraints?.carry).toBeUndefined();
      expect(input.constraints?.splitOrder).toBeUndefined();
    }
    const sets = (all: typeof plans) =>
      all
        .filter(({ input }) => inIt(input.now))
        .flatMap(({ workout }) => allEntries(workout.blocks).flatMap((entry) => entry.sets)).length;
    expect(sets(plans)).toBeLessThan(sets(own));
  });

  it('and says so where the deload is one of the weeks read, not this one or a later one', () => {
    const from = (days: number) => ({
      now,
      deload: { startsAt: addLocalDays(now, days), endsAt: addLocalDays(now, days + 7) },
    });
    expect([-7, 0, 1, 7, 27, 28].map((days) => readsDeload(from(days)))).toEqual([
      false,
      false,
      true,
      true,
      true,
      false,
    ]);
    expect(readsDeload({ now })).toBe(false);
  });

  it('with the coach focus, until a session has met it', () => {
    const plans = plansWith({ focus: createFocus('calves', now) });
    const trains = plans.map(({ workout }) =>
      allEntries(workout.blocks).some((entry) =>
        getExercise(entry.exerciseId)?.primaryMuscles.includes('calves'),
      ),
    );
    const met = trains.indexOf(true);
    expect(met).toBeGreaterThanOrEqual(0);
    expect(plans.map(({ input }) => input.constraints?.focusMuscle)).toEqual(
      plans.map((_, index) => (index <= met ? 'calves' : undefined)),
    );
  });
});
