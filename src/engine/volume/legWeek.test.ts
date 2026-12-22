import { describe, expect, it } from 'vitest';
import { addLocalDays } from '../../core/time/localDate';
import { createDefaultLocations } from '../../core/validation/location';
import {
  PROGRAM_STYLES,
  createDefaultProfile,
  type PhysiqueGoal,
  type UserProfile,
  type Weekday,
} from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import {
  GYM,
  averageSets,
  clockAt,
  lifter,
  onDays,
  plannedWeeks,
  templatesOf,
  trainWeeks,
  withPhysiqueGoal,
  type PlannedDay,
} from '../../test/physiqueWeeks';
import { record } from '../../test/records';
import { RULES } from '../rules/ruleTable';
import { CATCH_UP_TEMPLATE_IDS, allEntries, type GeneratedWorkout } from '../workout/types';
import { generateWorkout, legWeekMost, sessionLegs } from '../workoutGenerator/generate';
import {
  LEG_WEEK_MUSCLES,
  legDay,
  legDaysTo,
  legWeekSoFar,
  passesLegWeek,
  setsPastLegWeek,
  type LegSets,
} from './legWeek';
import { weeklyTargets } from './weeklyVolume';

/**
 * The most of a week's sessions the legs get (docs/research/week-reading-and-leg-weeks.md): on four
 * to six Strength days three of them fell in seven days, 27 to 30 sets of the quads or the glutes.
 * Every time is a clock time on this device, so the file runs as written in any zone. Synthetic data
 * only.
 */

const MOST = RULES.legWeekSets.value;
const at = (day: number, hour = 17) => new Date(2026, 6, day, hour).toISOString();
/** So many sets of a lift done on a day of July 2026 (the 6th is a Monday), in a session of a split. */
function did(
  day: number,
  exerciseId: string,
  sets: number,
  hour = 17,
  templateId = 'lower',
): WorkoutRecord {
  return {
    ...record(
      0,
      exerciseId,
      Array.from({ length: sets }, () => [8, 100, 2] as [number, number, number]),
      [8, 12],
    ),
    id: `w-${day}-${exerciseId}`,
    templateId,
    startedAt: at(day, hour),
    completedAt: at(day, hour + 1),
  };
}
const legs = (quads: number, hamstrings: number, glutes: number): LegSets => ({
  quads,
  hamstrings,
  glutes,
});
/** Sessions of ten sets for each leg muscle, whatever their template. */
const ten = () => legs(10, 10, 10);

const strength = lifter({ goals: { primary: 'strength', secondary: 'none' } });
const beginner = lifter({ experience: 'beginner', programStyle: 'auto' });
const FIVE: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
const SIX: Weekday[] = [...FIVE, 'sat'];

describe('a leg week’s sessions', () => {
  it('count a lift’s sets as the week does: a secondary muscle’s at half', () => {
    // The squat works the quads and the glutes, the hamstrings second; the leg extension the quads.
    const work = [
      { exerciseId: 'back-squat', sets: 4 },
      { exerciseId: 'leg-extension', sets: 3 },
      { exerciseId: 'barbell-bench-press', sets: 5 },
      { exerciseId: 'not-a-lift', sets: 5 },
    ];
    expect(legDay(at(6), work, ten()).sets).toEqual(legs(7, 2, 4));
  });

  it('count no more than the split’s session gives, and one cut short for what was done', () => {
    const work = (sets: number) => [{ exerciseId: 'leg-extension', sets }];
    expect(legDay(at(6), work(13), ten()).sets).toEqual(legs(10, 0, 0));
    expect(legDay(at(6), work(4), ten()).sets).toEqual(legs(4, 0, 0));
    // A leg lift on a day of the split with no leg sets: nothing.
    expect(legDay(at(6), work(4), legs(0, 0, 0)).sets).toEqual(legs(0, 0, 0));
  });

  it('are the day’s and those of the six days before it, warm-ups and sets not done apart', () => {
    // Monday's, some before breakfast and the rest late at night.
    const log = [
      did(6, 'leg-extension', 1, 5),
      did(6, 'leg-extension', 2, 22),
      did(9, 'leg-extension', 3),
      did(12, 'leg-curl', 2),
    ];
    // Sunday the 12th has Monday the 6th in it, at any hour; Monday the 13th has not.
    for (const hour of [0, 9, 23]) {
      expect(legWeekSoFar(log, at(12, hour), ten), `${hour}:00`).toEqual(legs(6, 2, 0));
      expect(legWeekSoFar(log, at(13, hour), ten), `${hour}:00`).toEqual(legs(3, 2, 0));
    }
    // The day before the last set: what came after is no part of it.
    expect(legWeekSoFar(log, at(9, 23), ten)).toEqual(legs(6, 0, 0));
    const first = did(6, 'leg-extension', 3);
    const partly: WorkoutRecord = {
      ...first,
      entries: first.entries.map((entry) => ({
        ...entry,
        sets: [
          { ...entry.sets[0]!, kind: 'warmup' },
          { ...entry.sets[1]!, completed: false },
          entry.sets[2]!,
        ],
      })),
    };
    expect(legDaysTo([partly], at(6, 23), ten).map((day) => day.sets)).toEqual([legs(1, 0, 0)]);
  });

  it('are past the most by a set more than it, never by a muscle the session does not train', () => {
    expect(passesLegWeek(legs(10, 10, 10), legs(10, 10, 10), MOST)).toBe(false);
    expect(passesLegWeek(legs(10, 10, 10.5), legs(10, 10, 10), MOST)).toBe(true);
    expect(passesLegWeek(legs(26, 0, 0), legs(0, 10, 0), MOST)).toBe(false);
    expect(passesLegWeek(legs(26, 26, 26), legs(0, 0, 0), MOST)).toBe(false);
    // A split with no most.
    expect(passesLegWeek(legs(26, 26, 26), legs(10, 10, 10), Infinity)).toBe(false);
  });

  it('add up how far the days ahead go past it, each with the six days before it', () => {
    const lower = (day: number) => legDay(at(day), [{ exerciseId: 'back-squat', sets: 10 }], ten());
    const upper = (day: number) => legDay(at(day), [], ten());
    // Three lower days in seven: the third ends a week of 30, ten past; the day after still does.
    const before = [lower(6), lower(8)];
    expect(setsPastLegWeek(before, [lower(11)], MOST)).toBe(10);
    expect(setsPastLegWeek(before, [lower(11), upper(12)], MOST)).toBe(20);
    // Monday the 13th no longer holds the 6th.
    expect(setsPastLegWeek(before, [upper(11), lower(13)], MOST)).toBe(0);
    expect(setsPastLegWeek(before, [upper(11)], MOST)).toBe(0);
    // A day far within it makes up for none that is past.
    expect(setsPastLegWeek(before, [lower(11), upper(20)], MOST)).toBe(10);
    expect(setsPastLegWeek(before, [lower(11)], Infinity)).toBe(0);
  });
});

describe('the most of them for a lifter', () => {
  it('is twenty sets where the split has several sessions without the legs, whatever the physique', () => {
    for (const goal of ['v-taper', 'lower-body', 'balanced'] as PhysiqueGoal[]) {
      for (const own of [lifter(), strength]) {
        for (const days of [['mon', 'tue', 'thu', 'fri'] as Weekday[], FIVE, SIX]) {
          expect(legWeekMost(onDays(withPhysiqueGoal(own, goal), days)), goal).toBe(MOST);
        }
      }
    }
  });

  it('is none where only the upper day is without them: at three days, and for a new lifter', () => {
    for (const own of [lifter(), strength]) {
      expect(legWeekMost(onDays(own, ['mon', 'wed', 'fri']))).toBe(Infinity);
    }
    for (const days of [['mon', 'tue', 'thu', 'fri'] as Weekday[], FIVE, SIX]) {
      expect(legWeekMost(onDays(beginner, days)), `${days.length} days`).toBe(Infinity);
    }
  });

  it('leaves room for two lower days a week at every style and level', () => {
    for (const experience of ['beginner', 'intermediate', 'advanced'] as const) {
      for (const programStyle of PROGRAM_STYLES) {
        const own = onDays(lifter({ experience, programStyle }), SIX);
        const lower = sessionLegs(own)('lower');
        for (const muscle of LEG_WEEK_MUSCLES) {
          expect(
            2 * lower[muscle],
            `${experience}, ${programStyle}: ${muscle}`,
          ).toBeLessThanOrEqual(MOST);
        }
      }
    }
  });
});

const workOf = (workout: Pick<GeneratedWorkout, 'blocks'>) =>
  allEntries(workout.blocks).map((entry) => ({
    exerciseId: entry.exerciseId,
    sets: entry.sets.filter((set) => set.kind === 'working').length,
  }));

/** The most of each leg muscle in any seven days of a run, as sessions count, and every set done. */
function fullest(profile: UserProfile, days: readonly PlannedDay[]) {
  const all = () => legs(Infinity, Infinity, Infinity);
  const most = (sessionOf: ReturnType<typeof sessionLegs>) => {
    const own = days.map((day) =>
      legDay(day.now, workOf(day.workout), sessionOf(day.workout.templateId)),
    );
    return Math.max(
      ...own.flatMap((day) =>
        LEG_WEEK_MUSCLES.map((muscle) =>
          own
            .filter((other) => other.day <= day.day && day.day - other.day < 7)
            .reduce((sum, other) => sum + other.sets[muscle], 0),
        ),
      ),
    );
  };
  return { sessions: most(sessionLegs(profile)), sets: most(all) };
}

describe('weeks planned within it', () => {
  // The most sets of a leg muscle in seven days as the plan was before, at five every day.
  const cases: [string, UserProfile, Weekday[], number][] = [
    ['Strength on four days', strength, ['mon', 'tue', 'thu', 'fri'], 27],
    ['Strength on five days', strength, ['mon', 'tue', 'wed', 'fri', 'sat'], 27],
    ['Strength on six days', strength, SIX, 27],
    ['Build muscle on five days', lifter(), ['mon', 'tue', 'wed', 'fri', 'sat'], 30],
    [
      'Bigger lower body on six Strength days',
      withPhysiqueGoal(strength, 'lower-body'),
      SIX,
      Infinity,
    ],
  ];

  it.each(cases)(
    'keep to it: %s',
    (_name, own, days, before) => {
      const profile = onDays(own, days);
      const run = plannedWeeks(profile, 7, [], 0, GYM, () => 17 * 60).days;
      const most = fullest(profile, run);
      expect(most.sessions).toBeLessThanOrEqual(MOST);
      // With the few sets the week's need or the physique puts on top of them.
      expect(most.sets).toBeLessThanOrEqual(MOST + 3);
      expect(most.sets).toBeLessThan(before);
      // And the legs still get the week their goals ask.
      const targets = weeklyTargets(profile);
      const late = run.filter((day) => day.week >= 1);
      for (const muscle of LEG_WEEK_MUSCLES) {
        expect(averageSets(late, muscle), muscle).toBeGreaterThanOrEqual(targets[muscle] - 1);
      }
    },
    60_000,
  );

  it('give two lower days a week where a set more goes on one of them', () => {
    // At home a lower day is seven, four and a half and ten sets, and the week's need puts a set
    // more on its hinge for the hamstrings: eleven of the glutes. With every set done counted, the
    // next lower day would have been the twenty-first, and none came for a week.
    const [home] = createDefaultLocations({ gymAccess: true }, clockAt(1));
    const profile = onDays({ ...createDefaultProfile(clockAt(1), 'home'), bodyweight: 185 }, SIX);
    const run = plannedWeeks(profile, 6, [], 0, home, () => 17 * 60).days;
    expect(
      run.some(
        (day) =>
          day.workout.templateId === 'lower' &&
          allEntries(day.workout.blocks).some((entry) => (entry.carried ?? 0) > 0),
      ),
    ).toBe(true);
    for (const week of templatesOf(run)) {
      expect(
        week.filter((id) => id === 'lower'),
        week.join(' '),
      ).toHaveLength(2);
    }
  }, 60_000);
});

describe('the session chosen within it', () => {
  const planned = (profile: UserProfile, history: WorkoutRecord[], now: string) =>
    generateWorkout({ profile, location: GYM, history, now, duration: 'default' });

  it('is one with no leg sets, however many of them the legs had', () => {
    const history = [6, 8, 10].flatMap((day) => [
      did(day, 'back-squat', 10),
      did(day, 'romanian-deadlift', 10),
    ]);
    const now = at(12, 9);
    for (const [name, profile] of [
      ['Build muscle, four days', onDays(lifter(), ['mon', 'tue', 'thu', 'fri'])],
      ['Build muscle, five days', onDays(lifter(), FIVE)],
      ['Strength, five days', onDays(strength, FIVE)],
    ] as const) {
      const sets = legDay(now, workOf(planned(profile, history, now)), ten()).sets;
      expect(sets, name).toEqual(legs(0, 0, 0));
    }
  });

  // Build muscle on five days: a day whose plan is a lower day, one lower day in the six before it.
  const profile = onDays(lifter(), FIVE);
  const { history: weeks } = trainWeeks(profile, 3);
  const now = weeks
    .filter((one) => one.templateId === 'lower')
    .map((one) => one.startedAt)
    .find((start) => {
      const before = weeks.filter((one) => one.startedAt < start);
      return legWeekSoFar(before, start, sessionLegs(profile)).quads === 10;
    })!;
  const before = weeks.filter((one) => one.startedAt < now);

  it('is the lower day whose turn it is, whatever was added to the last one', () => {
    // Four sets more of the squat by hand on the last lower day: fourteen of the quads.
    const last = before.map((one) => one.templateId).lastIndexOf('lower');
    const added = before.map((one, index) =>
      index !== last
        ? one
        : {
            ...one,
            entries: one.entries.map((entry, first) =>
              first > 0
                ? entry
                : {
                    ...entry,
                    sets: [
                      ...entry.sets,
                      ...entry.sets.slice(0, 1).flatMap((set) => [set, set, set, set]),
                    ],
                  },
            ),
          },
    );
    const all = () => legs(Infinity, Infinity, Infinity);
    expect(legWeekSoFar(added, now, all).quads).toBe(14);
    expect(planned(profile, before, now).templateId).toBe('lower');
    expect(planned(profile, added, now).templateId).toBe('lower');
  });

  it('reads no catch-up’s sets, as the split’s rotation reads none, nor a leg lift on another day', () => {
    // Four sets of the leg extension the day before. In a catch-up: the lower day still comes.
    const extension = did(1, 'leg-extension', 4);
    const caughtUp = (templateId: string): WorkoutRecord => ({
      ...extension,
      templateId,
      startedAt: addLocalDays(now, -1),
      completedAt: addLocalDays(now, -1),
    });
    for (const id of Object.values(CATCH_UP_TEMPLATE_IDS)) {
      expect(planned(profile, [...before, caughtUp(id)], now).templateId, id).toBe('lower');
    }
    // On that day's push day, where a leg lift to push may go: it does too. As a session of the
    // split with leg sets of its own, they hold it back.
    const yesterday = before[before.length - 1]!;
    const onIt = (templateId: string) => [
      ...before.slice(0, -1),
      { ...yesterday, templateId, entries: [...yesterday.entries, ...extension.entries] },
    ];
    expect(yesterday.templateId).toBe('push-arms');
    expect(planned(profile, onIt('push-arms'), now).templateId).toBe('lower');
    expect(planned(profile, onIt('full-body'), now).templateId).not.toBe('lower');
  });
});

describe('a leg lift to push within it', () => {
  it('takes no lower day from its week, and waits where the week has its place for it', () => {
    // Build muscle on six days, pushing the deadlift: an extra session of it would go on the first
    // Monday's push day. Its three sets counted as a leg session's, the week ahead lost a lower day,
    // and with it both of the reasons that hold the extra back.
    const profile: UserProfile = {
      ...onDays(lifter(), SIX),
      pushLift: { exerciseId: 'deadlift', target: 315, units: 'lb', since: '2026-07-01' },
    };
    const run = plannedWeeks(profile, 3, [], 0, GYM, () => 17 * 60).days;
    for (const week of templatesOf(run)) {
      expect(
        week.filter((id) => id === 'lower'),
        week.join(' '),
      ).toHaveLength(2);
    }
  }, 60_000);
});
