import { describe, expect, it } from 'vitest';
import type { MuscleId } from '../../catalog/muscles/muscles';
import type { UserProfile, Weekday } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { splitOrder } from '../planning/splitOrder';
import { asTheGoalsHadIt } from '../volume/physiqueShift';
import {
  GYM,
  averageSets,
  clockAt,
  lifter,
  onDays,
  plannedWeeks,
  sessionsOf,
  templatesOf,
  weeklySets,
  withPhysiqueGoal,
  type PlannedDay,
} from '../../test/physiqueWeeks';
import { generateWorkout } from './generate';

/**
 * The day's session under the Physique Goal (docs/research/physique-delivery.md): the lifter's goals
 * choose it, and the physique has no say. The days trained are read as the goals alone would have had
 * them (`asTheGoalsHadIt`), so what the physique changes one day moves no session after it. Weeks
 * planned as the store plans them (the split's order, the week's need) and trained as planned, each
 * workout as long as planned. Every time is a clock time on this device. Synthetic data only.
 */

const DEFAULT_DAYS: Weekday[] = ['mon', 'tue', 'thu', 'fri'];
const balanced = onDays(lifter(), DEFAULT_DAYS);
const taper = withPhysiqueGoal(balanced, 'v-taper');
const upper = withPhysiqueGoal(balanced, 'upper-body');
const lower = withPhysiqueGoal(balanced, 'lower-body');
const picked = withPhysiqueGoal(balanced, 'custom', ['rear-delts', 'calves']);
const LEGS: MuscleId[] = ['quads', 'hamstrings', 'glutes'];
const legsTooSoon = (days: readonly PlannedDay[]) =>
  days.filter((day) => day.tooSoon.some((muscle) => LEGS.includes(muscle)));

describe('the goals choose every session, whatever the physique', () => {
  it('nine weeks from an empty log: each physique’s weeks have Balanced’s sessions, in its order', () => {
    const plain = templatesOf(plannedWeeks(balanced, 9).days);
    // Balanced rotates push, pull and lower.
    expect(new Set(plain.flat())).toEqual(new Set(['push-arms', 'pull-arms', 'lower']));
    for (const profile of [taper, upper, lower, picked]) {
      const days = plannedWeeks(profile, 9).days;
      expect(templatesOf(days), sessionsOf(days)).toEqual(plain);
    }
  }, 120_000);

  it('picked after four weeks on Balanced, the weeks go on as they would have', () => {
    const before = plannedWeeks(balanced, 4);
    const plain = plannedWeeks(balanced, 6, before.history, 4).days;
    const shaped = plannedWeeks(taper, 6, before.history, 4).days;
    expect(templatesOf(shaped)).toEqual(templatesOf(plain));
    // And it did change the days: the physique's sets are in them.
    expect(averageSets(shaped, 'side-delts')).toBeGreaterThan(averageSets(plain, 'side-delts'));
  }, 60_000);

  it('orders the week ahead from the days as the goals would have had them', () => {
    // The first Friday with the physique: the goals move next week's push day before its pull day, and
    // read with the physique's sets in them the same days asked for no such change.
    const strong: UserProfile = {
      ...balanced,
      goals: { primary: 'build-muscle', secondary: 'strength' },
      schedule: { ...balanced.schedule, typicalDurationMinutes: 60 },
    };
    const shaped = withPhysiqueGoal(strong, 'v-taper');
    const start = plannedWeeks(strong, 3).history;
    const friday = plannedWeeks(shaped, 1, start, 3).days.at(-1)!;
    const order = (profile: UserProfile, history: readonly WorkoutRecord[]) =>
      splitOrder({ profile, location: GYM, history, now: friday.now, resets: null });
    const goals = order(strong, friday.before.map(asTheGoalsHadIt));
    expect(goals?.days.some((day) => day.templateId !== day.was)).toBe(true);
    expect(order(shaped, friday.before)).toEqual(goals);
    const asTrained = friday.before.map((one) => ({ ...one, physiqueShift: undefined }));
    expect(order(shaped, asTrained)).not.toEqual(goals);
  }, 60_000);

  it('keeps with each day what the physique changed of it, and nothing on a profile with none', () => {
    const shaped = plannedWeeks(taper, 3).days;
    const changed = shaped.filter((day) => day.workout.physiqueShift !== undefined);
    expect(changed.length).toBeGreaterThan(0);
    for (const day of plannedWeeks(balanced, 2).days) {
      expect(day.workout.physiqueShift).toBeUndefined();
      expect(day.workout.places).toBeUndefined();
    }
  }, 60_000);
});

describe('the legs’ week beside a physique', () => {
  it('Strength on five days: Bigger lower body keeps Balanced’s sessions and the legs’ recovery', () => {
    // The review: brought forward on every day the legs were short at all, a second lower day came
    // at ten of the quads' sixteen sets, 24 that week, and a full-body day the morning after.
    const strength = onDays({ ...lifter(), goals: { primary: 'strength', secondary: 'none' } }, [
      'mon',
      'tue',
      'wed',
      'fri',
      'sat',
    ]);
    const start = plannedWeeks(strength, 3);
    const plain = plannedWeeks(strength, 6, start.history, 3).days;
    const shaped = plannedWeeks(withPhysiqueGoal(strength, 'lower-body'), 6, start.history, 3).days;
    expect(templatesOf(shaped)).toEqual(templatesOf(plain));
    expect(legsTooSoon(plain)).toEqual([]);
    expect(legsTooSoon(shaped), sessionsOf(shaped)).toEqual([]);
    // The quads and the glutes already have the sixteen sets a week the physique asks; the
    // hamstrings and the calves get what is left to give.
    for (const muscle of LEGS) {
      for (const sets of weeklySets(shaped, muscle)) expect(sets, muscle).toBeLessThanOrEqual(20);
      expect(averageSets(shaped, muscle), muscle).toBeGreaterThanOrEqual(
        averageSets(plain, muscle),
      );
    }
    expect(averageSets(shaped, 'quads')).toBeGreaterThanOrEqual(16);
    for (const muscle of ['hamstrings', 'calves'] as const) {
      expect(averageSets(shaped, muscle), muscle).toBeGreaterThan(averageSets(plain, muscle));
    }
    // The Strength goal's own muscles keep their sets.
    for (const muscle of ['upper-back', 'chest', 'lats'] as const) {
      expect(averageSets(shaped, muscle), muscle).toBe(averageSets(plain, muscle));
    }
  }, 60_000);

  it('six days: the legs already have 20 sets a week on Balanced, and get no session more', () => {
    const six = onDays(lifter(), ['mon', 'tue', 'wed', 'thu', 'fri', 'sat']);
    const start = plannedWeeks(six, 3);
    const plain = plannedWeeks(six, 6, start.history, 3).days;
    const shaped = plannedWeeks(withPhysiqueGoal(six, 'lower-body'), 6, start.history, 3).days;
    expect(templatesOf(shaped)).toEqual(templatesOf(plain));
    expect(weeklySets(shaped, 'quads')).toEqual([20, 20, 20, 20, 20, 20]);
    // One lower day of the twelve comes back too soon, in the first week, as it does on Balanced.
    expect(
      legsTooSoon(shaped).map((day) => [day.week, day.day]),
      sessionsOf(shaped),
    ).toEqual([[3, 4]]);
    expect(legsTooSoon(plain).map((day) => [day.week, day.day])).toEqual([[3, 4]]);
  }, 60_000);

  it('a week with nothing trained: the first session is the goals’ own', () => {
    const first = (profile: UserProfile) =>
      generateWorkout({
        profile,
        location: GYM,
        history: [],
        now: clockAt(7),
        duration: 'default',
      }).templateId;
    expect(first(balanced)).toBe('push-arms');
    for (const profile of [taper, upper, lower]) expect(first(profile)).toBe(first(balanced));
  });
});

/** The last six of nine weeks planned from an empty log. */
const settled = (profile: UserProfile) => {
  const days = plannedWeeks(profile, 9).days;
  return days.slice(-6 * profile.schedule.weeklyFrequency);
};

describe('the V-taper never gives its own muscles less than Balanced in the review’s weeks', () => {
  // The review: in these weeks the V-taper's plans gave a muscle it names fewer sets than Balanced
  // while the muscle was still under its weekly target.
  const weeks: [Weekday[], number, MuscleId][] = [
    [['mon', 'tue', 'thu'], 45, 'lats'],
    [['mon', 'tue', 'thu'], 60, 'upper-chest'],
    [['mon', 'wed', 'fri'], 75, 'lats'],
    [['mon', 'wed', 'fri'], 45, 'upper-chest'],
    [['mon', 'tue', 'wed', 'thu'], 60, 'upper-chest'],
    [['mon', 'thu'], 60, 'upper-chest'],
  ];
  for (const [days, minutes, muscle] of weeks) {
    it(`${days.join(' ')}, ${minutes} minutes: ${muscle}`, () => {
      const plain = onDays(lifter(), days);
      const timed: UserProfile = {
        ...plain,
        schedule: { ...plain.schedule, typicalDurationMinutes: minutes },
      };
      const before = settled(timed);
      const after = settled(withPhysiqueGoal(timed, 'v-taper'));
      expect(averageSets(after, muscle)).toBeGreaterThanOrEqual(averageSets(before, muscle));
      expect(averageSets(after, 'side-delts')).toBeGreaterThanOrEqual(
        averageSets(before, 'side-delts'),
      );
    }, 60_000);
  }
});
