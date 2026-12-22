import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { requireExercise } from '../../catalog/exercises/catalog';
import type { MuscleId } from '../../catalog/muscles/muscles';
import type { UserProfile, Weekday } from '../../core/validation/profile';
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
import { weeklyTargets } from '../volume/weeklyVolume';
import { allEntries } from '../workout/types';
import { generateWorkout } from './generate';

/**
 * The session the Physique Goal may bring forward (docs/research/physique-goal.md, "The day's
 * session"): a muscle's share counts in a session's score only where the session's sets would take
 * it no further past the physique's week than the physique adds to that week, and only once
 * something has been trained in the last seven days. Weeks planned as the store plans them (the
 * split's order, the week's need) and trained as planned; the last six weeks of nine read. Every
 * time is a clock time on this device. Synthetic data only.
 */

const DEFAULT_DAYS: Weekday[] = ['mon', 'tue', 'thu', 'fri'];
const balanced = onDays(lifter(), DEFAULT_DAYS);
const taper = withPhysiqueGoal(balanced, 'v-taper');
const upper = withPhysiqueGoal(balanced, 'upper-body');
const lower = withPhysiqueGoal(balanced, 'lower-body');
/** The last six of nine weeks planned from an empty log. */
const settled = (profile: UserProfile) => {
  const days = plannedWeeks(profile, 9).days;
  return days.slice(-6 * profile.schedule.weeklyFrequency);
};
const sorted = (days: readonly PlannedDay[]) => templatesOf(days).map((week) => [...week].sort());
const LEGS: MuscleId[] = ['quads', 'hamstrings', 'glutes'];
const legsTooSoon = (days: readonly PlannedDay[]) =>
  days.filter((day) => day.tooSoon.some((muscle) => LEGS.includes(muscle)));

describe('the V-taper on the default four days', () => {
  const plain = settled(balanced);
  const shaped = settled(taper);

  it('turns the week into upper, lower, pull and push', () => {
    for (const week of sorted(shaped)) {
      expect(week).toEqual(['lower', 'pull-arms', 'push-arms', 'upper']);
    }
    // Balanced rotates push, pull and lower, an upper day once in six weeks.
    expect(
      templatesOf(plain)
        .flat()
        .filter((id) => id === 'upper'),
    ).toHaveLength(1);
  });

  it('gives the lats and the side delts clearly more, the upper chest a little more', () => {
    expect(averageSets(plain, 'lats')).toBe(10.5);
    expect(averageSets(shaped, 'lats')).toBe(14);
    expect(averageSets(plain, 'side-delts')).toBeCloseTo(6.83, 2);
    expect(averageSets(shaped, 'side-delts')).toBe(10.5);
    expect(averageSets(plain, 'upper-chest')).toBe(7.5);
    expect(averageSets(shaped, 'upper-chest')).toBe(8.5);
    // The arms keep what they had, and more.
    expect(averageSets(shaped, 'biceps')).toBeGreaterThanOrEqual(averageSets(plain, 'biceps'));
    expect(averageSets(shaped, 'triceps')).toBeGreaterThanOrEqual(averageSets(plain, 'triceps'));
  });

  it('trains the lower body every week, at its weekly sets', () => {
    const targets = weeklyTargets(taper);
    expect(weeklySets(shaped, 'quads')).toEqual([10, 10, 10, 10, 10, 10]);
    expect(weeklySets(shaped, 'glutes')).toEqual([10, 10, 10, 10, 10, 10]);
    // Within half a set of the week's target where a session's sets fall short of it.
    for (const muscle of ['hamstrings', 'calves'] as const) {
      for (const sets of weeklySets(shaped, muscle)) {
        expect(sets, muscle).toBeGreaterThanOrEqual(targets[muscle] - 0.5);
      }
    }
  });

  it('keeps the abs at their sets, and gives the obliques nothing more', () => {
    for (const sets of weeklySets(shaped, 'abs')) {
      expect(sets).toBeGreaterThanOrEqual(weeklyTargets(taper).abs);
    }
    expect(averageSets(shaped, 'obliques')).toBeLessThanOrEqual(averageSets(plain, 'obliques'));
    const direct = shaped
      .flatMap((day) => allEntries(day.workout.blocks))
      .filter((entry) => requireExercise(entry.exerciseId).primaryMuscles.includes('obliques'));
    expect(direct).toEqual([]);
  });

  it('does the same for a lifter who picks it after four weeks on Balanced', () => {
    const before = plannedWeeks(balanced, 4);
    const after = plannedWeeks(taper, 6, before.history, 4).days;
    for (const week of sorted(after)) {
      expect(week).toEqual(['lower', 'pull-arms', 'push-arms', 'upper']);
    }
    expect(averageSets(after, 'lats')).toBe(14);
    expect(averageSets(after, 'side-delts')).toBe(10.5);
    expect(averageSets(after, 'upper-chest')).toBe(8.5);
  });
});

describe('the research doc’s table of the default week', () => {
  const DOC = readFileSync(
    path.join(process.cwd(), 'docs', 'research', 'physique-goal.md'),
    'utf8',
  );
  const table = DOC.slice(DOC.indexOf('**Four days a week (the default schedule)'));
  const COLUMNS: MuscleId[] = [
    'lats',
    'side-delts',
    'upper-chest',
    'chest',
    'upper-back',
    'quads',
    'hamstrings',
    'glutes',
    'calves',
    'abs',
  ];
  const rowOf = (label: string) => {
    const line = table.split('\n').find((row) => row.startsWith(`| ${label} `))!;
    return line
      .split('|')
      .map((cell) => cell.trim())
      .slice(3, 3 + COLUMNS.length);
  };

  it('says the sets each physique’s plans give, as the plans give them', () => {
    const rows: [string, UserProfile][] = [
      ['Balanced', balanced],
      ['V-taper', taper],
      ['Bigger upper body', upper],
      ['Bigger lower body', lower],
    ];
    for (const [label, profile] of rows) {
      const days = settled(profile);
      expect(rowOf(label), label).toEqual(
        COLUMNS.map((muscle) => averageSets(days, muscle).toFixed(1)),
      );
    }
  }, 60_000);
});

describe('the other physiques on the default four days', () => {
  const plain = settled(balanced);

  it('Bigger upper body brings the upper day in too, and trains the back and the chest more', () => {
    const shaped = settled(upper);
    for (const week of sorted(shaped)) {
      expect(week).toEqual(['lower', 'pull-arms', 'push-arms', 'upper']);
    }
    for (const muscle of ['chest', 'upper-back', 'rear-delts', 'side-delts', 'lats'] as const) {
      expect(averageSets(shaped, muscle), muscle).toBeGreaterThanOrEqual(
        averageSets(plain, muscle) + 1.5,
      );
    }
    expect(averageSets(shaped, 'upper-chest')).toBeGreaterThan(averageSets(plain, 'upper-chest'));
  });

  it('Bigger lower body trains the legs more and keeps Balanced’s sessions', () => {
    const shaped = settled(lower);
    for (const muscle of LEGS) {
      expect(averageSets(shaped, muscle), muscle).toBeGreaterThanOrEqual(
        averageSets(plain, muscle) + 2,
      );
    }
    expect(averageSets(shaped, 'calves')).toBeGreaterThan(averageSets(plain, 'calves'));
    // Push, pull and lower in turn, as Balanced; no week past 20 sets of any leg muscle.
    expect(new Set(templatesOf(shaped).flat())).toEqual(
      new Set(['push-arms', 'pull-arms', 'lower']),
    );
    for (const muscle of LEGS) {
      expect(Math.max(...weeklySets(shaped, muscle)), muscle).toBeLessThanOrEqual(20);
    }
    // The upper body gives a set a muscle at most.
    for (const muscle of ['chest', 'lats', 'side-delts', 'upper-chest'] as const) {
      expect(averageSets(shaped, muscle), muscle).toBeGreaterThanOrEqual(
        averageSets(plain, muscle) - 1,
      );
    }
  });
});

describe('a session the physique does not bring forward', () => {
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
    for (const sets of weeklySets(shaped, 'quads')) expect(sets).toBeLessThanOrEqual(20);
    expect(averageSets(shaped, 'quads')).toBeGreaterThan(averageSets(plain, 'quads'));
    // The Strength goal's own muscles keep their sets.
    for (const muscle of ['upper-back', 'chest', 'lats'] as const) {
      expect(averageSets(shaped, muscle), muscle).toBe(averageSets(plain, muscle));
    }
  });

  it('six days: the legs already have 20 sets a week on Balanced, and get no session more', () => {
    const six = onDays(lifter(), ['mon', 'tue', 'wed', 'thu', 'fri', 'sat']);
    const start = plannedWeeks(six, 3);
    const plain = plannedWeeks(six, 6, start.history, 3).days;
    const shaped = plannedWeeks(withPhysiqueGoal(six, 'lower-body'), 6, start.history, 3).days;
    expect(templatesOf(shaped)).toEqual(templatesOf(plain));
    expect(weeklySets(shaped, 'quads')).toEqual([20, 20, 20, 20, 20, 20]);
    expect(legsTooSoon(shaped), sessionsOf(shaped)).toEqual([]);
  });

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
