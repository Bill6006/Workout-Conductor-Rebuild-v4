import { beforeAll, describe, expect, it } from 'vitest';
import { addLocalDays, localDayKey } from '../../core/time/localDate';
import {
  createDefaultProfile,
  type UserProfile,
  type Weekday,
} from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { GYM, lifter, onDays, plannedWeeks, type PlannedDay } from '../../test/physiqueWeeks';
import { record, RECORD_NOW } from '../../test/records';
import { entryAlternatives } from '../alternatives/entryAlternatives';
import { interpretFatigue } from '../recovery/fatigue';
import { muscleCoverage } from '../scoring/analytics';
import { analyzeStrategy } from '../strategy/strategy';
import { emptyCompleted, emptyConstraints, recalibrate } from '../recalibration/recalibrate';
import type { RecalibrationTrigger, SessionConstraints } from '../recalibration/types';
import { allEntries, type GeneratedWorkout, type SplitOrder } from '../workout/types';
import { generateWorkout } from '../workoutGenerator/generate';
import { computeExposure, computeMusclePriorities, computeWeeklyVolume } from './weeklyVolume';

/**
 * Every reading of the week and of the days since, at any minute
 * (docs/research/week-reading-and-leg-weeks.md). The week was counted back in hours, and the days
 * since a muscle or a lift by whole days: on the same weekdays each week the last session sat on the
 * edge, so ten minutes early or late planned another day. Synthetic data only.
 */

/** RECORD_NOW some minutes on. */
const later = (minutes: number) =>
  new Date(Date.parse(RECORD_NOW) + minutes * 60_000).toISOString();
const [EARLY, LATE] = [later(-10), later(10)];
const three = (reps: number, weight: number): [number, number, number][] => [
  [reps, weight, 2],
  [reps, weight, 2],
  [reps, weight, 2],
];

describe('the week the engines read, ten minutes either side of last week’s time', () => {
  const bench = [7, 14, 21].map((days) => record(days, 'barbell-bench-press', three(5, 185)));

  it('has last week’s session of this weekday once, and the one before in the week before', () => {
    for (const now of [EARLY, RECORD_NOW, LATE]) {
      expect(computeWeeklyVolume(bench, now).chest.direct, now).toBe(3);
      expect(computeWeeklyVolume(bench, now, 1).chest.direct, now).toBe(3);
    }
  });

  it('keeps two weeks of sessions for the rotation and the coach', () => {
    for (const now of [EARLY, RECORD_NOW, LATE]) {
      const exposure = computeExposure(bench, now);
      expect(exposure.sessionsLast14Days, now).toBe(2);
      expect(exposure.recentTemplates, now).toEqual(['push-arms', 'push-arms']);
    }
  });

  it('counts the sessions the fatigue card names', () => {
    for (const now of [EARLY, LATE]) {
      expect(interpretFatigue(bench, now).sessionsLast7Days, now).toBe(1);
    }
  });

  it('counts the days since from the day a workout was begun, one past midnight too', () => {
    const at = (days: number, hour: number, minute: number) => {
      const date = new Date(RECORD_NOW);
      date.setDate(date.getDate() - days);
      date.setHours(hour, minute, 0, 0);
      return date.toISOString();
    };
    const overnight = {
      ...record(4, 'barbell-bench-press', three(5, 185)),
      startedAt: at(4, 23, 30),
      completedAt: at(3, 0, 20),
    };
    const exposure = computeExposure([overnight], RECORD_NOW);
    expect(exposure.daysAgoMuscle.chest).toBe(4);
    expect(exposure.daysAgoExercise['barbell-bench-press']).toBe(4);
    // Recovery is read from its end.
    expect(exposure.daysSinceMuscle.chest).toBeLessThan(4);
  });

  it('ranks a muscle trained four days ago as fresh, in the same place', () => {
    const profile = createDefaultProfile(RECORD_NOW);
    const history = [record(4, 'barbell-bench-press', three(5, 185))];
    const ranked = (now: string) =>
      computeMusclePriorities(
        profile,
        computeWeeklyVolume(history, now),
        computeExposure(history, now),
      ).map((one) => `${one.muscle}: ${one.reason}`);
    expect(ranked(EARLY).find((one) => one.startsWith('chest'))).toContain('4 days since trained');
    expect(ranked(LATE)).toEqual(ranked(EARLY));
  });
});

describe('last week beside this week', () => {
  const profile = createDefaultProfile(RECORD_NOW);

  it('counts no set of this week in last week’s column', () => {
    const history = [2, 7, 9, 12, 13].map((days) =>
      record(days, 'dumbbell-romanian-deadlift', three(10, 100)),
    );
    const row = muscleCoverage(history, profile, RECORD_NOW).find(
      (one) => one.muscle === 'hamstrings',
    );
    // Last week's session of this weekday is this week's until today's is done: six sets this week
    // and nine last week, where fifteen were said for last week.
    expect(row).toMatchObject({ total: 6, lastWeekTotal: 9 });
  });

  it('says a muscle short both weeks is, and with last week’s own sets', () => {
    // Four sets of curls this week, on this weekday last week, and three last week, of thirteen asked:
    // read together, last week had seven, more than half its target, and nothing was said.
    const curls = (days: number, sets: number) =>
      record(
        days,
        'ez-bar-curl',
        Array.from({ length: sets }, (): [number, number, number] => [10, 60, 2]),
        [8, 12],
      );
    const others = [1, 8].map((days) => record(days, 'back-squat', three(5, 225)));
    const history = [curls(7, 4), curls(9, 3), ...others];
    const insight = analyzeStrategy({
      history,
      now: RECORD_NOW,
      profile,
      fatigue: interpretFatigue(history, RECORD_NOW),
    }).find((one) => one.kind === 'coverage' && one.muscle === 'biceps');
    expect(insight?.why[0]).toBe('4 of 13 sets this week and 3 of 13 last week.');
  });

  it('reads two weeks of workouts for it at any minute: three in them are enough', () => {
    // The third is two weeks back on this weekday: ten minutes late, it was past two weeks of hours.
    const curls = (days: number) => record(days, 'ez-bar-curl', three(10, 60), [8, 12]);
    const history = [curls(2), curls(9), record(14, 'back-squat', three(5, 225))];
    const short = (now: string, day?: string) =>
      analyzeStrategy({
        history,
        now,
        day,
        profile,
        fatigue: interpretFatigue(history, now),
      }).filter((one) => one.kind === 'coverage' && one.muscle === 'biceps');
    expect(short(EARLY)).toHaveLength(1);
    expect(short(LATE)).toEqual(short(EARLY));
    // A day on, two are left, but not beside a workout begun before midnight.
    const tomorrow = later(24 * 60);
    expect(short(tomorrow)).toEqual([]);
    expect(short(tomorrow, LATE)).toEqual(short(LATE));
  });
});

describe('the plan of the day, ten minutes either side of last week’s time', () => {
  it('says the whole days a session’s muscles had to recover, one almost whole with them', () => {
    const history = [
      'barbell-bench-press',
      'incline-dumbbell-press',
      'lateral-raise',
      'cable-triceps-pushdown',
      'ez-bar-curl',
    ].map((id) => record(3, id, three(10, 60), [8, 12]));
    const said = (now: string) =>
      generateWorkout({
        profile,
        location: GYM,
        history,
        now,
        duration: 'default',
        constraints: { templateId: 'push-arms' },
      }).explanation.reasons.filter((line) => /to recover/.test(line));
    // Trained three days ago at this time, over an hour's workout and with a late start today: three
    // days, never the two that are whole.
    for (const minutes of [-150, -70, -10, 0, 10]) {
      expect(said(later(minutes)), `${minutes} min`).toEqual([
        expect.stringContaining('have had 3+ days to recover'),
      ]);
    }
    // Half a day earlier than that: two of them.
    expect(said(later(-10 * 60))).toEqual([expect.stringContaining('have had 2+ days to recover')]);
  });

  const profile = onDays(lifter(), ['mon', 'tue', 'thu', 'fri']);
  const planAt = (history: readonly WorkoutRecord[], now: string) =>
    generateWorkout({ profile, location: GYM, history, now, duration: 'default', constraints: {} });
  const lifts = (history: readonly WorkoutRecord[], now: string) =>
    allEntries(planAt(history, now).blocks).map((entry) => entry.exerciseId);

  it('leaves a muscle trained two days ago out of neither the session nor its words', () => {
    const history = [record(2, 'barbell-bench-press', three(5, 185))];
    const words = (now: string) =>
      planAt(history, now).explanation.reasons.filter((line) => /to recover/.test(line));
    expect(words(EARLY)).toHaveLength(1);
    expect(words(LATE)).toEqual(words(EARLY));
    expect(words(EARLY)[0]).not.toMatch(/last two days/);
    // Yesterday's is.
    const yesterday = [record(1, 'barbell-bench-press', three(5, 185))];
    expect(planAt(yesterday, RECORD_NOW).explanation.reasons.join(' ')).toMatch(
      /Chest and Triceps trained in the last two days, so they sit out/,
    );
  });

  it('gives other lifts than yesterday’s for the same work, and those of two days ago again', () => {
    const own = ['incline-dumbbell-press', 'lateral-raise', 'ez-bar-curl'];
    const others = ['incline-barbell-bench-press', 'cable-lateral-raise', 'dumbbell-curl'];
    const push = (days: number, hour: number) => {
      const now = new Date(RECORD_NOW);
      now.setHours(hour, 30);
      return allEntries(
        generateWorkout({
          profile,
          location: GYM,
          history: own.map((id) => record(days, id, three(10, 60), [8, 12])),
          now: now.toISOString(),
          duration: 'default',
          constraints: { templateId: 'push-arms' },
        }).blocks,
      ).map((entry) => entry.exerciseId);
    };
    for (const hour of [0, 6, 12, 18, 23]) {
      expect(push(1, hour), `yesterday, at ${hour}`).toEqual(expect.arrayContaining(others));
      expect(push(2, hour), `two days ago, at ${hour}`).toEqual(expect.arrayContaining(own));
    }
  });

  it('keeps a lift done three weeks ago familiar', () => {
    const history = [record(21, 'incline-barbell-bench-press', three(8, 135))];
    expect(lifts(history, EARLY)).toContain('incline-barbell-bench-press');
    expect(lifts(history, LATE)).toEqual(lifts(history, EARLY));
  });

  describe('through weeks of training', () => {
    let days: PlannedDay[] = [];
    beforeAll(() => {
      days = plannedWeeks(profile, 5).days.slice(-8);
    }, 60_000);

    it('gives each day of two weeks the same session ten minutes early, on time and ten late', () => {
      for (const day of days) {
        const at = (minutes: number) =>
          lifts(day.before, new Date(Date.parse(day.now) + minutes * 60_000).toISOString());
        const where = `week ${day.week}, day ${day.day}`;
        expect(at(-10), where).toEqual(at(0));
        expect(at(10), where).toEqual(at(0));
      }
    });

    it('gives each of them one session at every hour of the day', () => {
      for (const day of days) {
        const at = (hour: number) => {
          const date = new Date(day.now);
          date.setHours(hour, 30);
          return planAt(day.before, date.toISOString()).templateId;
        };
        const hours = [0, 6, 12, 15, 18, 23].map(at);
        expect(new Set(hours).size, `week ${day.week}, day ${day.day}: ${hours.join(' ')}`).toBe(1);
      }
    });
  });
});

/** What a change of a workout under way starts from: its settings, and its sets lifted so far. */
interface UnderWay {
  constraints: SessionConstraints;
  done: number;
  /** The lift they are of, by its place in the plan. */
  on: number;
}

/**
 * A workout begun at half past eleven at night and changed twenty or forty minutes later, before
 * midnight and after it: its plan stays of the day it was begun. Read on the day after, every day
 * since a muscle, a lift or the lift to push was trained was one more, the sessions after today
 * moved a day, and the split's order gave the day another session.
 */
describe('a workout under way, twenty minutes in and forty, over midnight', () => {
  const pushing = (exerciseId: string) =>
    lifter({
      pushLift: { exerciseId, target: 315, units: 'lb', since: '2026-07-01T12:00:00.000Z' },
    });
  let nights: { of: string; profile: UserProfile; days: PlannedDay[] }[] = [];
  beforeAll(() => {
    nights = (
      [
        ['Build muscle', lifter()],
        ['Strength', lifter({ goals: { primary: 'strength', secondary: 'none' } })],
        ['a lift to push', pushing('overhead-press')],
      ] as const
    ).map(([of, profile]) => ({
      of,
      profile,
      days: plannedWeeks(profile, 5, [], 0, GYM, () => 23 * 60 + 30).days.slice(-8),
    }));
  }, 60_000);

  const after = (begun: string, minutes: number) =>
    new Date(Date.parse(begun) + minutes * 60_000).toISOString();
  const said = (workout: GeneratedWorkout) => ({
    lifts: allEntries(workout.blocks).map((entry) => `${entry.exerciseId} x${entry.sets.length}`),
    reasons: workout.explanation.reasons,
  });
  /** This change some minutes in, its first `done` sets lifted as planned. */
  const changed = (
    { profile, begun, history }: { profile: UserProfile; begun: string; history: WorkoutRecord[] },
    workout: GeneratedWorkout,
    minutes: number,
    trigger: RecalibrationTrigger,
    { constraints = emptyConstraints(), done = Infinity, on = 0 }: Partial<UnderWay> = {},
  ) => {
    const first = allEntries(workout.blocks)[on]!;
    const result = recalibrate({
      trigger,
      workout,
      completed: {
        ...emptyCompleted(),
        startedAt: begun,
        elapsedSeconds: done > 0 ? 20 * 60 : 0,
        sets: first.sets.slice(0, done).map((set) => ({
          entryId: first.id,
          exerciseId: first.exerciseId,
          setIndex: set.index,
          kind: set.kind,
          reps: set.targetReps[0],
          weight: set.targetWeight,
          rir: set.targetRir,
          completedAt: begun,
        })),
      },
      lockedEntryIds: [],
      currentEntryId: first.id,
      duration: trigger.type === 'duration' ? trigger.choice : 'default',
      profile,
      location: GYM,
      loading: { missingPlates: [] },
      history,
      constraints,
      reason: 'test',
      timestamp: after(begun, minutes),
    });
    if (!result.ok) throw new Error(result.error);
    return result;
  };
  it('is planned again as the day it was begun, its lift to push with it', () => {
    for (const { of, profile, days } of nights) {
      for (const { now, before, workout, constraints, week, day } of days) {
        const where = `${of}, week ${week}, day ${day}`;
        const over = (minutes: number) =>
          said(
            generateWorkout({
              profile,
              location: GYM,
              history: before,
              now: after(now, minutes),
              day: now,
              duration: 'default',
              constraints,
            }),
          );
        expect(over(20), where).toEqual(said(workout));
        expect(over(40), where).toEqual(said(workout));
      }
    }
  }, 60_000);

  it('is changed to the same lifts and sets, for the same reasons', () => {
    for (const { of, profile, days } of nights) {
      for (const { now: begun, before: history, workout, constraints, week, day } of days) {
        for (const choice of [30, 45] as const) {
          const [early, late] = [20, 40].map((minutes) =>
            changed(
              { profile, begun, history },
              workout,
              minutes,
              { type: 'duration', choice },
              { constraints: { ...emptyConstraints(), ...constraints } },
            ),
          );
          const where = `${of}, week ${week}, day ${day}, ${choice} min`;
          expect(said(late!.workout), where).toEqual(said(early!.workout));
          expect(late!.constraints, where).toEqual(early!.constraints);
        }
      }
    }
  }, 60_000);

  it('keeps the split’s order it is trained in, and says it', () => {
    const { profile, days } = nights[0]!;
    const { now: begun, before: history } = days.find((one) => one.workout.templateId === 'lower')!;
    const order: SplitOrder = {
      days: [
        { day: localDayKey(begun), templateId: 'lower', was: 'pull-arms' },
        { day: localDayKey(addLocalDays(begun, 1)), templateId: 'pull-arms', was: 'lower' },
      ],
      spared: ['quads'],
      fewer: [],
    };
    const workout = generateWorkout({
      profile,
      location: GYM,
      history,
      now: begun,
      duration: 'default',
      constraints: { splitOrder: order },
    });
    const line = workout.explanation.reasons.find((one) => one.includes('in place of'));
    expect(line).toMatch(/^Lower body today in place of Pull/);
    for (const minutes of [20, 40]) {
      const result = changed(
        { profile, begun, history },
        workout,
        minutes,
        { type: 'duration', choice: 45 },
        { constraints: { ...emptyConstraints(), splitOrder: order } },
      );
      expect(result.constraints.splitOrder, `${minutes} minutes in`).toEqual(order);
      expect(result.workout.explanation.reasons, `${minutes} minutes in`).toContain(line);
    }
  });

  it('offers the same lifts in a swap, in the same places', () => {
    const { profile, days } = nights[0]!;
    for (const { now, before, workout, week, day } of days) {
      for (const block of workout.blocks) {
        for (const entry of block.entries) {
          const offered = (minutes: number) =>
            entryAlternatives({
              profile,
              location: GYM,
              workout,
              block,
              entry,
              constraints: emptyConstraints(),
              completed: { sets: [], startedAt: now },
              history: before,
              now: after(now, minutes),
            }).candidates.map((one) => one.exercise.id);
          expect(offered(40), `week ${week}, day ${day}, ${entry.exerciseId}`).toEqual(offered(20));
        }
      }
    }
  });

  describe('on a Thursday', () => {
    const begun = new Date(2026, 8, 10, 23, 30).toISOString();
    /** A session some days before, at six in the evening. */
    const ago = (days: number, ...lifts: [string, number][]): WorkoutRecord => {
      const when = new Date(2026, 8, 10 - days, 18).toISOString();
      const entries = lifts.flatMap(
        ([exerciseId, sets]) =>
          record(0, exerciseId, Array<[number, number, number]>(sets).fill([6, 100, 2])).entries,
      );
      return { ...record(days, 'plank', []), startedAt: when, completedAt: when, entries };
    };
    const planned = (profile: UserProfile, history: WorkoutRecord[], templateId: string) =>
      generateWorkout({
        profile,
        location: GYM,
        history,
        now: begun,
        duration: 'default',
        constraints: { templateId },
      });

    it('weighs the extra sets’ muscles over the seven days they were planned in', () => {
      const bench = pushing('barbell-bench-press');
      for (const [why, days, minutes, history] of [
        // Counted from Friday, Saturday's skull-crushers and those of the Saturday to come were in
        // one seven days, and today's lost two sets.
        [
          'the Saturdays either side',
          ['mon', 'tue', 'wed', 'thu', 'sat'],
          60,
          [
            ago(5, ['barbell-bench-press', 2], ['skull-crusher', 5]),
            ago(2, ['skull-crusher', 3]),
            ago(1, ['barbell-row', 3]),
          ],
        ],
        // Last Friday's sets were out of them, and today's pushdown had two more.
        [
          'last Friday',
          ['mon', 'tue', 'thu', 'fri'],
          75,
          [
            ago(6, ['barbell-bench-press', 3], ['skull-crusher', 2]),
            ago(4, ['cable-triceps-pushdown', 6]),
            ago(3, ['skull-crusher', 6]),
          ],
        ],
      ] as [string, Weekday[], number, WorkoutRecord[]][]) {
        const scheduled = onDays(bench, days);
        const profile = {
          ...scheduled,
          schedule: { ...scheduled.schedule, typicalDurationMinutes: minutes },
        };
        const workout = planned(profile, history, 'pull-arms');
        expect(allEntries(workout.blocks)[0], why).toMatchObject({
          exerciseId: 'barbell-bench-press',
          push: 'extra',
        });
        const at = (minutesIn: number) =>
          said(
            changed(
              { profile, begun, history },
              workout,
              minutesIn,
              { type: 'duration', choice: 'default' },
              { done: 1 },
            ).workout,
          );
        expect(at(40), why).toEqual(at(20));
      }
    });

    it('is read by today once another was trained since, on another device', () => {
      // Monday's bench press is three days back on Thursday, and Pull is planned with an extra one.
      // Left there, and picked up on Saturday, the day after a push day trained on another device.
      const profile = onDays(pushing('barbell-bench-press'), ['mon', 'tue', 'thu', 'fri']);
      const history = [ago(3, ['barbell-bench-press', 4])];
      const workout = planned(profile, history, 'pull-arms');
      expect(allEntries(workout.blocks)[0]).toMatchObject({
        exerciseId: 'barbell-bench-press',
        push: 'extra',
      });
      const saturday = 42 * 60;
      const since = [...history, ago(-1, ['barbell-bench-press', 4])];
      const picked = (trained: WorkoutRecord[]) =>
        said(
          changed(
            { profile, begun, history: trained },
            workout,
            saturday,
            { type: 'duration', choice: 45 },
            // The row begun, the bench press still to do.
            { done: 1, on: 1 },
          ).workout,
        );
      expect(picked(history).lifts.join(' ')).toMatch(/barbell-bench-press/);
      expect(picked(since).lifts.join(' ')).not.toMatch(/barbell-bench-press/);
      expect(picked(since).reasons).toContain(
        'No extra Barbell Bench Press today: its last session was yesterday, and it takes 2 days between sessions.',
      );
      // Each lift's swap list too: as for a workout not begun.
      const offered = (startedAt: string | null) =>
        workout.blocks.flatMap((block) =>
          block.entries.map((entry) =>
            entryAlternatives({
              profile,
              location: GYM,
              workout,
              block,
              entry,
              constraints: emptyConstraints(),
              completed: { sets: [], startedAt },
              history: since,
              now: after(begun, saturday),
            }).candidates.map((one) => one.exercise.id),
          ),
        );
      expect(offered(begun)).toEqual(offered(null));
    });

    it('gives a lift to push made easier its own sets back, no more', () => {
      // Friday's five sets are in its last seven days on Thursday, and out of them on Friday.
      const profile = onDays(pushing('back-squat'), ['mon', 'thu', 'sat']);
      const history = [ago(6, ['back-squat', 5]), ago(4, ['back-squat', 4])];
      const workout = planned(profile, history, 'lower');
      expect(allEntries(workout.blocks)[0]).toMatchObject({
        exerciseId: 'back-squat',
        push: 'natural',
      });
      const day = { profile, begun, history };
      const eased = changed(
        day,
        workout,
        15,
        { type: 'intensity', direction: 'easier' },
        { done: 0 },
      );
      const back = (minutes: number) =>
        said(
          changed(
            day,
            eased.workout,
            minutes,
            { type: 'intensity', direction: 'harder' },
            { constraints: eased.constraints, done: 0 },
          ).workout,
        );
      expect(back(40)).toEqual(back(20));
    });
  });
});
