import { describe, expect, it } from 'vitest';
import { requireExercise } from '../../catalog/exercises/catalog';
import { TRAINING_ROLES } from '../../catalog/exercises/exerciseSchema';
import type { UserProfile, Weekday } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import {
  GYM,
  clockAt,
  lifter,
  needToday,
  trainWeeks,
  withPhysiqueGoal,
  workingSetsOf,
} from '../../test/physiqueWeeks';
import { muscleLoads } from '../alternatives/signals';
import { catchUpSpec } from '../planning/catchUp';
import { goalsTimeReading } from '../planning/goalsTime';
import { longerOffer, nextLonger, priorityMuscles } from '../planning/longerOffer';
import { plannedRecord, weekModel } from '../planning/weekModel';
import { recommendNextTarget } from '../progression/progression';
import { prescribe } from '../progression/roles';
import { recoveryWindows, tooSoonToday } from '../recovery/recovery';
import { muscleCoverage } from '../scoring/analytics';
import { allEntries, type GeneratedWorkout } from '../workout/types';
import { generateWorkout, isPhysiqueMoveLine, sessionDose } from './generate';

/**
 * What the Physique Goal never overrides (docs/research/physique-goal.md): recovery and readiness
 * still decide whether a muscle trains today, every lift progresses by the rules it had, and the
 * rest of the conductor reads the physique's muscles as it reads any priority muscle. Every time is
 * a clock time on this device.
 */

const balanced = lifter();
const taper = withPhysiqueGoal(balanced, 'v-taper');

/** One lift done at a time on this device, each set at this reserve. */
const done = (
  at: string,
  exerciseId: string,
  sets: number,
  rir: number,
  extra: Partial<WorkoutRecord> = {},
): WorkoutRecord => ({
  id: `w-${exerciseId}-${at}`,
  startedAt: at,
  completedAt: at,
  locationId: 'gym',
  templateId: null,
  endedEarly: false,
  rating: null,
  skippedExerciseIds: [],
  painJoints: [],
  readiness: null,
  prs: [],
  entries: [
    {
      exerciseId,
      sets: Array.from({ length: sets }, () => ({
        kind: 'working' as const,
        reps: 12,
        weight: 20,
        rir,
        completed: true,
      })),
    },
  ],
  ...extra,
});
const moves = (workout: GeneratedWorkout) =>
  workout.explanation.fittingSteps.filter(isPhysiqueMoveLine);
const carriedFor = (workout: GeneratedWorkout) =>
  allEntries(workout.blocks).flatMap((entry) => entry.carriedFor ?? []);

describe('recovery and readiness over the physique', () => {
  // A V-taper lifter on three days, the week trained up to its upper day on Friday.
  const days: Weekday[] = ['mon', 'wed', 'fri'];
  const threeDays: UserProfile = {
    ...taper,
    schedule: { ...taper.schedule, weeklyFrequency: 3, availableDays: days },
  };
  let log = trainWeeks(threeDays, 2).history;
  for (const day of [21, 23]) {
    const now = clockAt(day);
    const planned = generateWorkout({
      profile: threeDays,
      location: GYM,
      history: log,
      now,
      duration: 'default',
      constraints: { carry: needToday(threeDays, log, now) },
    });
    log = [...log, plannedRecord(now, planned)];
  }
  const friday = clockAt(25);
  const upperDay = (history: WorkoutRecord[], constraints = {}) =>
    generateWorkout({
      profile: threeDays,
      location: GYM,
      history,
      now: friday,
      duration: 'default',
      constraints: {
        templateId: 'upper',
        carry: needToday(threeDays, history, friday),
        ...constraints,
      },
    });

  it('gives the side delts a set more when they are rested', () => {
    const rested = upperDay(log);
    expect(carriedFor(rested)).toContain('side-delts');
    expect(workingSetsOf(rested, 'lateral-raise')).toBe(4);
  });

  it('gives them none while they are inside their recovery window, though the week still owes them', () => {
    // The side delts trained to failure the evening before.
    const sore = [...log, done(clockAt(24, 18), 'lateral-raise', 4, 0)];
    expect(needToday(threeDays, sore, friday)['side-delts']).toBeGreaterThanOrEqual(1);
    const held = upperDay(sore);
    expect(carriedFor(held)).not.toContain('side-delts');
    expect(moves(held).join(' ')).not.toContain('more side delts');
    // No lift for them takes more than its own sets.
    for (const entry of allEntries(held.blocks)) {
      if (!requireExercise(entry.exerciseId).primaryMuscles.includes('side-delts')) continue;
      expect(entry.carried ?? 0).toBe(0);
      expect(entry.sets.filter((set) => set.kind === 'working').length).toBeLessThanOrEqual(3);
    }
    // The "too soon" check names them, as it would for any muscle.
    const windows = recoveryWindows(sore, { now: friday });
    expect(tooSoonToday(held, windows, friday).map((item) => item.muscle)).toContain('side-delts');
  });

  it('moves no set on a day the check-in holds back', () => {
    const cold = upperDay(log, {
      readiness: {
        energy: 3,
        soreness: 3,
        sleep: 3,
        motivation: 3,
        jointDiscomfort: [],
        timePressure: false,
        illness: 'head',
      },
    });
    expect(moves(cold)).toEqual([]);
    expect(carriedFor(cold)).toEqual([]);
    expect(workingSetsOf(cold, 'ez-bar-curl')).toBeGreaterThan(0);
  });

  it('chooses the day’s session by what has recovered, not by the physique', () => {
    const pull = generateWorkout({
      profile: taper,
      location: GYM,
      history: [],
      now: clockAt(7),
      duration: 'default',
      constraints: { templateId: 'pull-arms' },
    });
    // The lats trained yesterday: today's session is the lower body's for the V-taper too.
    const next = (profile: UserProfile) =>
      generateWorkout({
        profile,
        location: GYM,
        history: [plannedRecord(clockAt(7), pull)],
        now: clockAt(8),
        duration: 'default',
      }).templateId;
    expect(next(taper)).toBe('lower');
    expect(next(taper)).toBe(next(balanced));
  });

  it('leaves a muscle trained in the last 48 hours out of a catch-up, though the week is short of it', () => {
    const { history } = trainWeeks(balanced, 2);
    const monday = clockAt(21);
    const first = generateWorkout({
      profile: balanced,
      location: GYM,
      history,
      now: monday,
      duration: 'default',
    });
    const trained = [...history, plannedRecord(monday, first)];
    const wednesday = clockAt(23);
    const muscles = (records: WorkoutRecord[]) =>
      catchUpSpec(
        weekModel({ profile: taper, location: GYM, history: records, now: wednesday }),
        taper,
        'catch-up',
        (muscle) => sessionDose(taper, muscle),
      ).muscles.map((item) => item.muscle);
    expect(muscles(trained)[0]).toBe('side-delts');
    // Tuesday evening's lateral raises: the side delts wait, and the rest of the catch-up stands.
    const sore = muscles([...trained, done(clockAt(22, 18), 'lateral-raise', 3, 1)]);
    expect(sore).not.toContain('side-delts');
    expect(sore).toContain('upper-chest');
  });
});

describe('progression under a physique', () => {
  it('prescribes every role as it did', () => {
    for (const id of ['lat-pulldown', 'lateral-raise', 'incline-dumbbell-press', 'back-squat']) {
      for (const role of TRAINING_ROLES) {
        expect(prescribe(requireExercise(id), role, taper), `${id} ${role}`).toEqual(
          prescribe(requireExercise(id), role, balanced),
        );
      }
    }
  });

  it('recommends the same next target for a lift the physique emphasises', () => {
    const exercise = requireExercise('lateral-raise');
    const history = [
      done(clockAt(1), 'lateral-raise', 3, 1),
      done(clockAt(4), 'lateral-raise', 3, 2),
    ];
    const target = (profile: UserProfile) =>
      recommendNextTarget({
        exercise,
        role: 'isolation',
        prescription: prescribe(exercise, 'isolation', profile),
        history,
        profile,
        now: clockAt(7),
      });
    expect(target(taper)).toEqual(target(balanced));
    expect(target(taper).weight).not.toBeNull();
  });

  it('plans each lift of a session at the same sets, reps, reserve and load', () => {
    // A push day logged with real loads, then the next push day for both lifters.
    const logged: WorkoutRecord = {
      ...done(clockAt(1), 'barbell-bench-press', 4, 2),
      templateId: 'push-arms',
      entries: [
        ...done(clockAt(1), 'barbell-bench-press', 4, 2).entries,
        ...done(clockAt(1), 'incline-dumbbell-press', 3, 1).entries,
        ...done(clockAt(1), 'lateral-raise', 3, 1).entries,
      ],
    };
    const plan = (profile: UserProfile) =>
      generateWorkout({
        profile,
        location: GYM,
        history: [logged],
        now: clockAt(8),
        duration: 'default',
        constraints: { templateId: 'push-arms' },
      });
    const plain = allEntries(plan(balanced).blocks);
    const shaped = allEntries(plan(taper).blocks);
    expect(shaped.map((entry) => entry.exerciseId)).toEqual(plain.map((entry) => entry.exerciseId));
    for (const [at, entry] of shaped.entries()) {
      expect(entry.sets, entry.exerciseId).toEqual(plain[at]!.sets);
      expect(entry.progression, entry.exerciseId).toEqual(plain[at]!.progression);
      expect(entry.restSeconds).toBe(plain[at]!.restSeconds);
    }
  });
});

describe('the rest of the conductor reads the physique’s muscles', () => {
  it('counts them as the lifter’s priority muscles', () => {
    expect(priorityMuscles(taper)).toEqual([
      'upper-chest',
      'side-delts',
      'lats',
      'biceps',
      'triceps',
    ]);
    expect(priorityMuscles(balanced)).toEqual([]);
    expect(priorityMuscles(withPhysiqueGoal(balanced, 'lower-body'))).toEqual([
      'quads',
      'hamstrings',
      'glutes',
      'calves',
    ]);
    // The obliques only once the lifter picks them.
    expect(priorityMuscles(withPhysiqueGoal(balanced, 'custom', ['obliques']))).toEqual([
      'obliques',
    ]);
  });

  it('reads a muscle as behind its week against the physique’s target', () => {
    const five = [done(clockAt(22), 'lat-pulldown', 5, 2)];
    // Five sets: half of ten, and under two fifths of thirteen.
    expect(muscleLoads(five, balanced, clockAt(23)).lats).toBe('open');
    expect(muscleLoads(five, taper, clockAt(23)).lats).toBe('behind');
    const row = (profile: UserProfile) =>
      muscleCoverage(five, profile, clockAt(23)).find((item) => item.muscle === 'lats')!;
    expect(row(balanced)).toMatchObject({ target: 10, priority: false });
    expect(row(taper)).toMatchObject({ target: 13, priority: true });
  });

  it('offers a longer session for one of them, where Balanced has none to offer it for', () => {
    const { history } = trainWeeks(balanced, 2);
    const now = clockAt(24);
    const offer = (profile: UserProfile) => {
      const at = (duration: 30 | 45) =>
        generateWorkout({
          profile,
          location: GYM,
          history,
          now,
          duration,
          constraints: { templateId: 'pull-arms' },
        });
      return longerOffer({
        profile,
        week: weekModel({ profile, location: GYM, history, now, todayLength: 30 }),
        now,
        plan: at(30),
        next: nextLonger(30, 60),
        trial: at(45),
        recovering: () => false,
        skipped: new Set(),
      });
    };
    expect(offer(balanced)).toBeNull();
    expect(offer(taper)).toMatchObject({ choice: 45, muscles: ['biceps'] });
    // Never for a muscle still recovering: the physique does not lift that hold.
    const { history: again } = trainWeeks(balanced, 2);
    expect(
      longerOffer({
        profile: taper,
        week: weekModel({ profile: taper, location: GYM, history: again, now, todayLength: 30 }),
        now,
        plan: generateWorkout({
          profile: taper,
          location: GYM,
          history: again,
          now,
          duration: 30,
          constraints: { templateId: 'pull-arms' },
        }),
        next: nextLonger(30, 60),
        trial: generateWorkout({
          profile: taper,
          location: GYM,
          history: again,
          now,
          duration: 45,
          constraints: { templateId: 'pull-arms' },
        }),
        recovering: (muscle) => muscle === 'biceps',
        skipped: new Set(),
      }),
    ).toBeNull();
  });

  it('names them on the goals-and-time card after three short weeks', () => {
    // Three weeks of one 30-minute session of squats: every upper-body muscle under four sets.
    const short = [8, 15, 22].map((day) =>
      done(clockAt(day), 'back-squat', 4, 2, { plannedMinutes: 30 }),
    );
    const now = clockAt(28);
    expect(goalsTimeReading(taper, short, now)?.muscles).toEqual([
      'upper-chest',
      'side-delts',
      'lats',
      'biceps',
      'triceps',
    ]);
    // Balanced has no priority muscles: the card reads the major muscles.
    expect(goalsTimeReading(balanced, short, now)?.muscles).toContain('chest');
  });
});
