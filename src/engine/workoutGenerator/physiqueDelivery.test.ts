import { describe, expect, it } from 'vitest';
import type { MuscleId } from '../../catalog/muscles/muscles';
import type { PhysiqueGoal, UserProfile, Weekday } from '../../core/validation/profile';
import {
  averageSets,
  costsOf,
  gainOf,
  lifter,
  onDays,
  plannedWeeks,
  withPhysiqueGoal,
} from '../../test/physiqueWeeks';

/**
 * What a physique brings the muscles it names, and what it never costs, over whole weeks
 * (docs/research/physique-delivery.md): each lifter's weeks planned and trained with the physique
 * and without it, on the schedules, lengths and goals where the plans differ most. The measuring
 * itself, over hundreds of weeks, is in the doc. Synthetic data only.
 */

const TWO: Weekday[] = ['mon', 'thu'];
const THREE: Weekday[] = ['mon', 'wed', 'fri'];
const FOUR: Weekday[] = ['mon', 'tue', 'thu', 'fri'];
const FIVE: Weekday[] = ['mon', 'tue', 'wed', 'fri', 'sat'];
const WORK_WEEK: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
const SIX: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

interface Case {
  physique: PhysiqueGoal;
  emphasis?: MuscleId[];
  goals: UserProfile['goals'];
  days: Weekday[];
  minutes: UserProfile['schedule']['typicalDurationMinutes'];
  /** Every lift on its own, with no pairs. */
  straight?: true;
  /** The least it brings each muscle it names that was short of its target, averaged. */
  gain: number;
  /** The sets a week the muscles it brings the most reach, at least. */
  most?: Partial<Record<MuscleId, number>>;
}

const MUSCLE: UserProfile['goals'] = { primary: 'build-muscle', secondary: 'none' };
const BOTH: UserProfile['goals'] = { primary: 'build-muscle', secondary: 'strength' };
const STRENGTH: UserProfile['goals'] = { primary: 'strength', secondary: 'build-muscle' };
const ARMS: UserProfile['goals'] = { primary: 'bigger-arms', secondary: 'none' };
const MUSCLE_ARMS: UserProfile['goals'] = { primary: 'build-muscle', secondary: 'bigger-arms' };

const CASES: Case[] = [
  {
    physique: 'v-taper',
    goals: BOTH,
    days: FOUR,
    minutes: 60,
    gain: 1.5,
    most: { lats: 13 },
  },
  {
    physique: 'v-taper',
    goals: MUSCLE,
    days: FOUR,
    minutes: 60,
    gain: 1.75,
    most: { 'side-delts': 9.5, lats: 12 },
  },
  { physique: 'v-taper', goals: BOTH, days: THREE, minutes: 45, gain: 0.5 },
  {
    physique: 'v-taper',
    goals: STRENGTH,
    days: FIVE,
    minutes: 45,
    gain: 1.5,
    most: { 'side-delts': 8 },
  },
  { physique: 'v-taper', goals: BOTH, days: TWO, minutes: 60, gain: 0.25 },
  // The goals name the arms, and they had more than the goals ask: with nothing taken from them, the
  // app's own default lifter had not one set more for a physique.
  { physique: 'v-taper', goals: MUSCLE_ARMS, days: FOUR, minutes: 60, gain: 2.75 },
  { physique: 'upper-body', goals: MUSCLE_ARMS, days: FIVE, minutes: 45, gain: 0.75 },
  { physique: 'v-taper', goals: ARMS, days: FOUR, minutes: 45, gain: 1.25 },
  { physique: 'upper-body', goals: BOTH, days: FIVE, minutes: 60, gain: 0.75 },
  { physique: 'upper-body', goals: MUSCLE, days: SIX, minutes: 75, gain: 0.75 },
  { physique: 'lower-body', goals: BOTH, days: FOUR, minutes: 60, gain: 0.25 },
  { physique: 'lower-body', goals: MUSCLE, days: THREE, minutes: 75, gain: 0.75 },
  {
    physique: 'custom',
    emphasis: ['rear-delts', 'calves'],
    goals: BOTH,
    days: FOUR,
    minutes: 60,
    gain: 0.75,
  },
  // Given today, a set for the hamstrings had them worked again too soon the day after tomorrow.
  {
    physique: 'custom',
    emphasis: ['chest', 'side-delts', 'hamstrings', 'abs'],
    goals: BOTH,
    days: THREE,
    minutes: 60,
    gain: 1.5,
  },
  // Weeks whose sessions came in another order: read with the physique's own targets, and read from
  // the days as trained.
  {
    physique: 'custom',
    emphasis: ['obliques', 'traps', 'forearms'],
    goals: STRENGTH,
    days: WORK_WEEK,
    minutes: 45,
    gain: 2.75,
  },
  {
    physique: 'custom',
    emphasis: ['obliques', 'traps', 'forearms'],
    goals: STRENGTH,
    days: WORK_WEEK,
    minutes: 75,
    gain: 5,
  },
  // Half an hour, where a lift picked for the forearms in a slot left out for time put another out:
  // the rear delts' at four days, and at three the biceps' own.
  {
    physique: 'custom',
    emphasis: ['forearms'],
    goals: MUSCLE,
    days: FOUR,
    minutes: 30,
    gain: 0,
  },
  {
    physique: 'custom',
    emphasis: ['forearms'],
    goals: MUSCLE,
    days: THREE,
    minutes: 30,
    gain: 0,
  },
  // With the triceps rested, a set of the bench press was tried first and did not fit: the week's need
  // stopped there, and the incline press had none of the set the goals' own plan gives it.
  {
    physique: 'custom',
    emphasis: ['lats', 'forearms'],
    goals: MUSCLE,
    days: SIX,
    minutes: 30,
    straight: true,
    gain: 0.5,
  },
];

const nameOf = (item: Case) =>
  `${item.physique}${item.emphasis ? ` (${item.emphasis.join(', ')})` : ''}, ${item.goals.primary} then ${item.goals.secondary}, ${item.days.length} days, ${item.minutes} minutes${item.straight ? ', no pairs' : ''}`;

describe('a physique over whole weeks', () => {
  for (const item of CASES) {
    it(`${nameOf(item)}: brings its muscles more, and costs no other its week`, () => {
      const base = onDays({ ...lifter(), goals: item.goals }, item.days);
      const plain: UserProfile = {
        ...base,
        schedule: { ...base.schedule, typicalDurationMinutes: item.minutes },
        techniques: { ...base.techniques, supersets: !item.straight && base.techniques.supersets },
      };
      const shaped = withPhysiqueGoal(plain, item.physique, item.emphasis);
      // Four weeks without it, as a lifter who changes to it has; then six with it, the last four read.
      const start = plannedWeeks(plain, 4).history;
      const read = (profile: UserProfile) =>
        plannedWeeks(profile, 6, start, 4).days.slice(-4 * item.days.length);
      const before = read(plain);
      const after = read(shaped);
      expect(costsOf(shaped, before, after)).toEqual([]);
      expect(gainOf(shaped, before, after)).toBeGreaterThanOrEqual(item.gain);
      for (const [muscle, sets] of Object.entries(item.most ?? {}) as [MuscleId, number][]) {
        expect(averageSets(after, muscle), muscle).toBeGreaterThanOrEqual(sets);
        expect(averageSets(before, muscle), muscle).toBeLessThan(sets);
      }
    }, 60_000);
  }
});
