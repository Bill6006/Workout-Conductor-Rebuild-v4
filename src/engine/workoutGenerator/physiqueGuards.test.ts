import { describe, expect, it } from 'vitest';
import { registerCustomExercises, requireExercise } from '../../catalog/exercises/catalog';
import { TRAINING_ROLES, type CatalogExercise } from '../../catalog/exercises/exerciseSchema';
import type { MuscleId } from '../../catalog/muscles/muscles';
import type { UserProfile, Weekday } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import {
  GYM,
  clockAt,
  lifter,
  needToday,
  setsFor,
  trainWeeks,
  withPhysiqueGoal,
  workingSetsOf,
} from '../../test/physiqueWeeks';
import { muscleLoads } from '../alternatives/signals';
import { RULES } from '../rules/ruleTable';
import { emptyCompleted, emptyConstraints, recalibrate } from '../recalibration/recalibrate';
import type { Readiness, RecalibrationTrigger, SessionConstraints } from '../recalibration/types';
import { catchUpSpec } from '../planning/catchUp';
import { goalsTimeReading } from '../planning/goalsTime';
import { longerOffer, nextLonger, priorityMuscles } from '../planning/longerOffer';
import { plannedRecord, weekModel } from '../planning/weekModel';
import { recommendNextTarget } from '../progression/progression';
import { prescribe } from '../progression/roles';
import { recoveryWindows, tooSoonToday } from '../recovery/recovery';
import { muscleCoverage } from '../scoring/analytics';
import { interpretFatigue } from '../recovery/fatigue';
import { analyzeStrategy } from '../strategy/strategy';
import { physiqueEmphasis } from '../volume/physique';
import { allEntries, type GeneratedWorkout } from '../workout/types';
import { dropCarried, generateWorkout, physiqueFit, sessionDose } from './generate';
import { isPhysiqueMoveLine, physiqueMoveLine } from './physiqueMove';

/**
 * What the Physique Goal never overrides (docs/research/physique-goal.md): recovery and readiness
 * still decide whether a muscle trains today, every lift progresses by the rules it had, and the
 * rest of the conductor reads the physique's muscles as it reads any priority muscle. Every time is
 * a clock time on this device.
 */

const balanced = lifter();
const taper = withPhysiqueGoal(balanced, 'v-taper');

/** The same plan with its sets moved for the physique undone by hand: each set back where it came from. */
function withMovesUndone(plan: GeneratedWorkout): GeneratedWorkout {
  const twin = structuredClone(plan);
  const entries = allEntries(twin.blocks);
  for (const giver of entries.filter((entry) => entry.gave !== undefined)) {
    const taker = entries.find((entry) => entry.id === giver.gave?.to);
    delete giver.gave;
    const last = [...giver.sets].reverse().find((set) => set.kind === 'working')!;
    const at = giver.sets.indexOf(last) + 1;
    const index = Math.max(...giver.sets.map((set) => set.index)) + 1;
    giver.sets = [...giver.sets.slice(0, at), { ...last, index }, ...giver.sets.slice(at)];
    if (taker) dropCarried(taker, () => false, 1);
  }
  for (const entry of entries) delete entry.carriedFrom;
  for (const block of twin.blocks) {
    block.rounds = Math.max(
      ...block.entries.map((entry) => entry.sets.filter((set) => set.kind === 'working').length),
    );
  }
  return twin;
}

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
        // The side delts the one short of the physique's own, and the triceps owed so much that they
        // spare one set, and no whole lift's place.
        carry: { ...needToday(threeDays, history, friday), 'upper-chest': 0, triceps: 6.5 },
        ...constraints,
      },
    });

  it('gives the side delts more when they are rested', () => {
    const rested = upperDay(log);
    expect(carriedFor(rested)).toContain('side-delts');
    // Three of its own, and the ones they were given.
    expect(workingSetsOf(rested, 'lateral-raise')).toBeGreaterThan(3);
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
    expect(muscles(trained)).toContain('side-delts');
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

describe('a set moved, when the day later holds it back', () => {
  // The review: the set a lift gave was held back by a check-in after a short night, and the lift
  // that gave it never had it back, while "Why this workout" still said it moved. A V-taper lifter on
  // Monday, Wednesday and Friday; Wednesday is the upper day. Two sets of lateral raises on Monday
  // evening leave the side delts just outside their window when Wednesday is planned.
  const days: Weekday[] = ['mon', 'wed', 'fri'];
  const threeDays: UserProfile = {
    ...taper,
    schedule: { ...taper.schedule, weeklyFrequency: 3, availableDays: days },
  };
  const plainDays: UserProfile = { ...threeDays, physique: undefined };
  let log = trainWeeks(threeDays, 2).history;
  const monday = clockAt(21);
  const first = generateWorkout({
    profile: threeDays,
    location: GYM,
    history: log,
    now: monday,
    duration: 'default',
    constraints: { carry: needToday(threeDays, log, monday) },
  });
  log = [...log, plannedRecord(monday, first), done(clockAt(21, 17), 'lateral-raise', 2, 2)];
  const wednesday = clockAt(23);
  const day = (profile: UserProfile) => {
    // Owed so much today, the triceps can spare one set and no more: one set moves, where a whole
    // lift's place would go to the side delts (`givePlaces`).
    const carry = { ...needToday(profile, log, wednesday), triceps: 6.5 };
    const plan = generateWorkout({
      profile,
      location: GYM,
      history: log,
      now: wednesday,
      duration: 'default',
      constraints: { carry },
    });
    type State = { workout: GeneratedWorkout; constraints: SessionConstraints };
    const start: State = { workout: plan, constraints: { ...emptyConstraints(), carry } };
    // One change after another, each on what the change before it left, as the store chains them.
    const step = (from: State, trigger: RecalibrationTrigger): State => {
      const result = recalibrate({
        trigger,
        workout: from.workout,
        completed: emptyCompleted(),
        lockedEntryIds: [],
        currentEntryId: null,
        duration: 'default',
        profile,
        location: GYM,
        loading: { missingPlates: [] },
        history: log,
        constraints: from.constraints,
        reason: 'review',
        timestamp: wednesday,
      });
      if (!result.ok) throw new Error(result.error);
      return { workout: result.workout, constraints: result.constraints ?? from.constraints };
    };
    const after = (trigger: RecalibrationTrigger): GeneratedWorkout => step(start, trigger).workout;
    const idOf = (exerciseId: string) =>
      allEntries(plan.blocks).find((entry) => entry.exerciseId === exerciseId)!.id;
    return { plan, after, start, step, idOf };
  };
  const SHORT_NIGHT: Readiness = {
    energy: 3,
    soreness: 2,
    sleep: 2,
    motivation: 3,
    jointDiscomfort: [],
    timePressure: false,
  };
  const working = (workout: GeneratedWorkout) =>
    allEntries(workout.blocks).reduce(
      (sum, entry) => sum + entry.sets.filter((set) => set.kind === 'working').length,
      0,
    );
  const MOVED = physiqueMoveLine(
    'Cable Triceps Pushdown',
    'Lateral Raise',
    ['triceps'],
    'side-delts',
  );
  const shaped = day(threeDays);
  const plain = day(plainDays);

  it('baseline: the pushdown gave the lateral raise a set; Balanced moved none', () => {
    expect(shaped.plan.templateId).toBe('upper');
    expect(shaped.plan.explanation.fittingSteps).toContain(MOVED);
    expect(workingSetsOf(shaped.plan, 'cable-triceps-pushdown')).toBe(2);
    expect(workingSetsOf(shaped.plan, 'lateral-raise')).toBe(4);
    expect(workingSetsOf(plain.plan, 'cable-triceps-pushdown')).toBe(3);
    expect(working(shaped.plan)).toBe(working(plain.plan));
  });

  it('gives the pushdown its set back when a short night holds the moved set back', () => {
    const held = shaped.after({ type: 'readiness', readiness: SHORT_NIGHT });
    const lateral = allEntries(held.blocks).find((entry) => entry.exerciseId === 'lateral-raise')!;
    expect(lateral.carried ?? 0).toBe(0);
    expect(workingSetsOf(held, 'lateral-raise')).toBe(3);
    expect(workingSetsOf(held, 'cable-triceps-pushdown')).toBe(3);
    expect(working(held)).toBe(working(plain.after({ type: 'readiness', readiness: SHORT_NIGHT })));
    // And no longer says the set moved.
    expect(held.explanation.fittingSteps.filter(isPhysiqueMoveLine)).toEqual([]);
    for (const entry of allEntries(held.blocks)) {
      expect(entry.gave).toBeUndefined();
      expect(entry.carriedFrom).toBeUndefined();
    }
  });

  it('a hard start eases the lift that gave a set as it eases it with no set moved', () => {
    // The second review: the ease was laid before the set came back, and passed the pushdown by as
    // eased, so it kept a set more than with no set moved.
    const hard: RecalibrationTrigger = {
      type: 'bad-start',
      low: true,
      lifts: ['barbell-bench-press'],
    };
    const eased = shaped.after(hard);
    const easedPlain = plain.after(hard);
    expect(workingSetsOf(eased, 'cable-triceps-pushdown')).toBe(
      workingSetsOf(easedPlain, 'cable-triceps-pushdown'),
    );
    expect(working(eased)).toBe(working(easedPlain));
  });

  it('“Make it easier” takes a pinned lift that gave a set to the day’s own count', () => {
    // The second review: rebuilt from the sets it kept and then given the set back, the pinned
    // pushdown had three sets on a day made easier, where with no set moved it had two.
    const easier = (x: typeof shaped) => {
      const pinned = x.step(x.start, {
        type: 'pin',
        entryId: x.idOf('cable-triceps-pushdown'),
        pinned: true,
      });
      return x.step(pinned, { type: 'intensity', direction: 'easier' }).workout;
    };
    expect(workingSetsOf(easier(shaped), 'cable-triceps-pushdown')).toBe(
      workingSetsOf(easier(plain), 'cable-triceps-pushdown'),
    );
    expect(working(easier(shaped))).toBe(working(easier(plain)));
  });

  it('“Make it easier” sets a pinned lift that took a set from its own sets', () => {
    // The review's fuzz: cut with the moved set as its own and then held back, a pinned lateral
    // raise kept one set on a day made easier, where with no set moved it kept two.
    const easier = (x: typeof shaped) => {
      const pinned = x.step(x.start, {
        type: 'pin',
        entryId: x.idOf('lateral-raise'),
        pinned: true,
      });
      return x.step(pinned, { type: 'intensity', direction: 'easier' }).workout;
    };
    expect(workingSetsOf(easier(shaped), 'lateral-raise')).toBe(
      workingSetsOf(easier(plain), 'lateral-raise'),
    );
    expect(working(easier(shaped))).toBe(working(easier(plain)));
  });

  // A check-in that changes the reserve alone (a head cold) sets a kept lift from the count it
  // has: the set a pinned lift gave counts as its own, and a pinned lift that took one is set from
  // its own. Counted where it stood, the pushdown gave its set twice, and the lateral raise kept it.
  const HEAD_COLD: Readiness = {
    energy: 3,
    soreness: 1,
    sleep: 3,
    motivation: 3,
    jointDiscomfort: [],
    timePressure: false,
    illness: 'head',
  };
  for (const pinned of ['cable-triceps-pushdown', 'lateral-raise']) {
    it(`a head cold leaves the pinned ${pinned} as with no set moved`, () => {
      const cold = (x: typeof shaped) => {
        const kept = x.step(x.start, { type: 'pin', entryId: x.idOf(pinned), pinned: true });
        return x.step(kept, { type: 'readiness', readiness: HEAD_COLD }).workout;
      };
      expect(workingSetsOf(cold(shaped), pinned)).toBe(workingSetsOf(cold(plain), pinned));
      expect(working(cold(shaped))).toBe(working(cold(plain)));
    });
  }

  it('a pinned lift the day leaves at its floor gives no set: it comes home', () => {
    // The lateral raise's four sets are done, the set it took among them, so it cannot go back by
    // the gate. Made easier, the pinned pushdown would give it again at one set: it keeps two.
    const raise = allEntries(shaped.plan.blocks).find(
      (entry) => entry.exerciseId === 'lateral-raise',
    )!;
    const completed = {
      ...emptyCompleted(),
      startedAt: wednesday,
      sets: raise.sets
        .filter((set) => set.kind === 'working')
        .map((set) => ({
          entryId: raise.id,
          exerciseId: raise.exerciseId,
          setIndex: set.index,
          kind: 'working' as const,
          reps: 12,
          weight: set.targetWeight ?? null,
          rir: 2,
          completedAt: wednesday,
        })),
    };
    const run = (
      workout: GeneratedWorkout,
      constraints: SessionConstraints,
      trigger: RecalibrationTrigger,
    ) => {
      const result = recalibrate({
        trigger,
        workout,
        completed,
        lockedEntryIds: [],
        currentEntryId: null,
        duration: 'default',
        profile: threeDays,
        location: GYM,
        loading: { missingPlates: [] },
        history: log,
        constraints,
        reason: 'review',
        timestamp: wednesday,
      });
      if (!result.ok) throw new Error(result.error);
      return { workout: result.workout, constraints: result.constraints ?? constraints };
    };
    const kept = run(shaped.plan, shaped.start.constraints, {
      type: 'pin',
      entryId: shaped.idOf('cable-triceps-pushdown'),
      pinned: true,
    });
    const easier = run(kept.workout, kept.constraints, { type: 'intensity', direction: 'easier' });
    expect(workingSetsOf(easier.workout, 'cable-triceps-pushdown')).toBe(2);
    // And the plan no longer says a set moved: the set is back where it came from.
    const pushdown = allEntries(easier.workout.blocks).find(
      (entry) => entry.exerciseId === 'cable-triceps-pushdown',
    );
    expect(pushdown?.gave).toBeUndefined();
    expect(easier.workout.explanation.fittingSteps.filter(isPhysiqueMoveLine)).toEqual([]);
  });

  const HARD_START: RecalibrationTrigger = {
    type: 'bad-start',
    low: true,
    lifts: ['barbell-bench-press'],
  };

  it('a lift that took a set, swapped while under way, gives it back: its stand-in owes its own', () => {
    // The re-check's second pass: the stand-in took the moved set as one of its own, past every
    // hold, and "Why this workout" still said the set moved to the lateral raise.
    const chain = (x: typeof shaped, profile: UserProfile) => {
      const raise = allEntries(x.plan.blocks).find(
        (entry) => entry.exerciseId === 'lateral-raise',
      )!;
      const first = raise.sets.find((set) => set.kind === 'working')!;
      const completed = {
        ...emptyCompleted(),
        startedAt: wednesday,
        currentEntryId: raise.id,
        sets: [
          {
            entryId: raise.id,
            exerciseId: raise.exerciseId,
            setIndex: first.index,
            kind: 'working' as const,
            reps: 12,
            weight: first.targetWeight ?? null,
            rir: 2,
            completedAt: wednesday,
          },
        ],
      };
      const run = (
        from: { workout: GeneratedWorkout; constraints: SessionConstraints },
        trigger: RecalibrationTrigger,
      ) => {
        const result = recalibrate({
          trigger,
          workout: from.workout,
          completed,
          lockedEntryIds: [],
          currentEntryId: completed.currentEntryId,
          duration: 'default',
          profile,
          location: GYM,
          loading: { missingPlates: [] },
          history: log,
          constraints: from.constraints,
          reason: 'review',
          timestamp: wednesday,
        });
        if (!result.ok) throw new Error(result.error);
        return { workout: result.workout, constraints: result.constraints ?? from.constraints };
      };
      const swapped = run(x.start, {
        type: 'replace',
        entryId: raise.id,
        exerciseId: 'cable-lateral-raise',
      });
      return { done: completed, after: run(swapped, HARD_START).workout };
    };
    const sideDeltsToDo = (state: ReturnType<typeof chain>) =>
      allEntries(state.after.blocks)
        .filter((entry) => requireExercise(entry.exerciseId).primaryMuscles.includes('side-delts'))
        .reduce(
          (sum, entry) =>
            sum +
            entry.sets.filter(
              (set) =>
                set.kind === 'working' &&
                !state.done.sets.some(
                  (logged) => logged.entryId === entry.id && logged.setIndex === set.index,
                ),
            ).length,
          0,
        );
    const moved = chain(shaped, threeDays);
    const unmovedDay = chain(plain, plainDays);
    expect(sideDeltsToDo(moved)).toBe(sideDeltsToDo(unmovedDay));
    expect(workingSetsOf(moved.after, 'cable-triceps-pushdown')).toBe(
      workingSetsOf(unmovedDay.after, 'cable-triceps-pushdown'),
    );
    expect(moved.after.explanation.fittingSteps.filter(isPhysiqueMoveLine)).toEqual([]);
    // The stopped raise owes, and says it owes, its own sets: "Stopped: 1 of 3 sets done".
    const stopped = (state: ReturnType<typeof chain>) =>
      allEntries(state.after.blocks).find(
        (entry) => entry.exerciseId === 'lateral-raise' && entry.stopped !== undefined,
      )?.stopped?.owed;
    expect(stopped(moved)).toBe(stopped(unmovedDay));
  });

  it('a moved set is still to come while its lift has another to do, whichever was done first', () => {
    // The third pass read the set in the moved set's place as the moved one: done out of order, the
    // move stood, past every hold. A lift's sets are alike: with one of the raise's four done, the
    // moved set is among the three to come and goes home with the swap, and what stands in owes the
    // two left of the lift's own.
    const chain = (x: typeof shaped, profile: UserProfile) => {
      const raise = allEntries(x.plan.blocks).find(
        (entry) => entry.exerciseId === 'lateral-raise',
      )!;
      const working = raise.sets.filter((set) => set.kind === 'working');
      const last = working[working.length - 1]!;
      const completed = {
        ...emptyCompleted(),
        startedAt: wednesday,
        currentEntryId: raise.id,
        sets: [
          {
            entryId: raise.id,
            exerciseId: raise.exerciseId,
            setIndex: last.index,
            kind: 'working' as const,
            reps: 12,
            weight: last.targetWeight ?? null,
            rir: 2,
            completedAt: wednesday,
          },
        ],
      };
      const result = recalibrate({
        trigger: { type: 'replace', entryId: raise.id, exerciseId: 'cable-lateral-raise' },
        workout: x.plan,
        completed,
        lockedEntryIds: [],
        currentEntryId: raise.id,
        duration: 'default',
        profile,
        location: GYM,
        loading: { missingPlates: [] },
        history: log,
        constraints: x.start.constraints,
        reason: 'review',
        timestamp: wednesday,
      });
      if (!result.ok) throw new Error(result.error);
      return { workout: result.workout, planned: working.length };
    };
    const moved = chain(shaped, threeDays);
    const unmovedDay = chain(plain, plainDays);
    expect(moved.planned).toBe(4);
    expect(
      allEntries(moved.workout.blocks).filter((entry) => entry.gave || entry.carriedFrom),
    ).toEqual([]);
    for (const [exerciseId, sets] of [
      ['cable-lateral-raise', 2],
      ['cable-triceps-pushdown', 3],
    ] as const) {
      expect(workingSetsOf(moved.workout, exerciseId), exerciseId).toBe(sets);
      expect(workingSetsOf(unmovedDay.workout, exerciseId), exerciseId).toBe(sets);
    }
    expect(moved.workout.explanation.fittingSteps.filter(isPhysiqueMoveLine)).toEqual([]);
  });

  it('a moved set the lifter takes off by hand is off for good, and goes home to no lift', () => {
    const { start, step, idOf } = shaped;
    const count = (state: typeof start, id: string) =>
      allEntries(state.workout.blocks)
        .find((entry) => entry.exerciseId === id)!
        .sets.filter((set) => set.kind === 'working').length;
    const fewer = step(start, {
      type: 'sets',
      entryId: idOf('lateral-raise'),
      workingDelta: -1,
    });
    expect(count(fewer, 'lateral-raise')).toBe(count(start, 'lateral-raise') - 1);
    // The lifter asked for one set less today, so the pushdown stays as it was planned.
    expect(count(fewer, 'cable-triceps-pushdown')).toBe(count(start, 'cable-triceps-pushdown'));
    expect(
      allEntries(fewer.workout.blocks).filter((entry) => entry.gave || entry.carriedFrom),
    ).toEqual([]);
    expect(moves(fewer.workout)).toEqual([]);
  });

  it('keeps the moved set held back through a change made under a hard start', () => {
    // The second review: the ease's record of the lateral raise kept the moved set, and "Lighter"
    // for the side delts, laid from it, left them a set more than with no set moved.
    const lighter: RecalibrationTrigger = { type: 'lighter', muscle: 'side-delts' };
    const after = (x: typeof shaped) => x.step(x.step(x.start, HARD_START), lighter).workout;
    expect(workingSetsOf(after(shaped), 'lateral-raise')).toBe(
      workingSetsOf(after(plain), 'lateral-raise'),
    );
    expect(working(after(shaped))).toBe(working(after(plain)));
  });

  it('a hard start taken back leaves the move undone at both ends', () => {
    // The second review: taken back, the hard start gave the lateral raise the moved set again
    // beside the one the pushdown had back.
    const back = shaped.step(shaped.step(shaped.start, HARD_START), {
      type: 'bad-start',
      low: false,
      lifts: [],
    });
    expect(workingSetsOf(back.workout, 'lateral-raise')).toBe(3);
    expect(workingSetsOf(back.workout, 'cable-triceps-pushdown')).toBe(3);
    expect(working(back.workout)).toBe(working(plain.plan));
    // A short night after it plans the day as a short night with no detour.
    const night: RecalibrationTrigger = { type: 'readiness', readiness: SHORT_NIGHT };
    const after = shaped.step(back, night).workout;
    const direct = shaped.step(shaped.start, night).workout;
    expect(workingSetsOf(after, 'lateral-raise')).toBe(workingSetsOf(direct, 'lateral-raise'));
    expect(workingSetsOf(after, 'cable-triceps-pushdown')).toBe(
      workingSetsOf(direct, 'cable-triceps-pushdown'),
    );
  });

  it('a set coming back under a hard start leaves the week’s own sets held back off', () => {
    // A lift that gave a set may hold sets the week's need gave it too: the hard start holds those
    // back, and the set coming back must not bring them back with it.
    const withNeed = (x: typeof shaped) => {
      const workout = structuredClone(x.plan);
      const block = workout.blocks.find((candidate) =>
        candidate.entries.some((entry) => entry.exerciseId === 'cable-triceps-pushdown'),
      )!;
      const pushdown = block.entries.find(
        (entry) => entry.exerciseId === 'cable-triceps-pushdown',
      )!;
      const last = [...pushdown.sets].reverse().find((set) => set.kind === 'working')!;
      pushdown.sets = [
        ...pushdown.sets,
        { ...last, index: Math.max(...pushdown.sets.map((set) => set.index)) + 1 },
      ];
      pushdown.carried = 1;
      pushdown.carriedFor = ['triceps'];
      block.rounds = pushdown.sets.filter((set) => set.kind === 'working').length;
      return x.step({ ...x.start, workout }, HARD_START).workout;
    };
    expect(workingSetsOf(withNeed(shaped), 'cable-triceps-pushdown')).toBe(
      workingSetsOf(withNeed(plain), 'cable-triceps-pushdown'),
    );
    expect(working(withNeed(shaped))).toBe(working(withNeed(plain)));
  });

  it('says no set moved after a hard start takes the week’s sets off', () => {
    const eased = shaped.after({ type: 'bad-start', low: true, lifts: ['barbell-bench-press'] });
    expect(allEntries(eased.blocks).filter((entry) => (entry.carried ?? 0) > 0)).toEqual([]);
    expect(eased.explanation.fittingSteps.filter(isPhysiqueMoveLine)).toEqual([]);
    expect(workingSetsOf(eased, 'cable-triceps-pushdown')).toBeGreaterThanOrEqual(
      workingSetsOf(shaped.plan, 'cable-triceps-pushdown'),
    );
  });
});

describe('a set moved, coming back to a lift the day eases for good', () => {
  // The review's fuzz: a curl gave a set to the lateral raise it is paired with, and the raise was
  // begun. "Lighter" for the biceps eases the curl for good, as a lift paired with one under way,
  // and at its floor it took no set. A hard start then held the moved set back, and the set came
  // back to the curl past the ease: three sets where, with no set moved, it had two.
  const days: Weekday[] = ['mon', 'tue', 'thu', 'fri'];
  const fourDays: UserProfile = {
    ...taper,
    schedule: { ...taper.schedule, weeklyFrequency: days.length, availableDays: days },
  };
  const { history } = trainWeeks(fourDays, 3);
  const now = clockAt(28);
  // An upper day that owes the side delts a set more than their lift has, which the biceps can spare.
  const carry = { 'side-delts': 4, biceps: 3, triceps: 6 };
  const plan = generateWorkout({
    profile: fourDays,
    location: GYM,
    history,
    now,
    duration: 'default',
    constraints: { carry, templateId: 'upper' },
  });
  const entries = allEntries(plan.blocks);
  const block = plan.blocks.find((candidate) =>
    candidate.entries.some((entry) =>
      candidate.entries.some((other) => other.gave?.to === entry.id),
    ),
  );
  const curl = block?.entries.find((entry) => entry.gave !== undefined);
  const raise = entries.find((entry) => entry.id === curl?.gave?.to);
  const first = raise?.sets.find((set) => set.kind === 'working');
  const completed = {
    ...emptyCompleted(),
    startedAt: now,
    currentEntryId: raise?.id ?? null,
    sets: [
      {
        entryId: raise?.id ?? '',
        exerciseId: raise?.exerciseId ?? '',
        setIndex: first?.index ?? 0,
        kind: 'working' as const,
        reps: 10,
        weight: first?.targetWeight ?? null,
        rir: 2,
        completedAt: now,
      },
    ],
  };
  type State = { workout: GeneratedWorkout; constraints: SessionConstraints };
  const step = (from: State, trigger: RecalibrationTrigger): State => {
    const result = recalibrate({
      trigger,
      workout: from.workout,
      completed,
      lockedEntryIds: [],
      currentEntryId: completed.currentEntryId,
      duration: 'default',
      profile: fourDays,
      location: GYM,
      loading: { missingPlates: [] },
      history,
      constraints: from.constraints,
      reason: 'review',
      timestamp: now,
    });
    if (!result.ok) throw new Error(result.error);
    return { workout: result.workout, constraints: result.constraints ?? from.constraints };
  };
  const setsOf = (state: State, id: string | undefined) =>
    allEntries(state.workout.blocks)
      .find((entry) => entry.id === id)
      ?.sets.filter((set) => set.kind === 'working').length;

  it('the day: a curl that gave a set, paired with the lateral raise that took it', () => {
    expect(curl?.exerciseId).toBe('ez-bar-curl');
    expect(raise?.exerciseId).toBe('lateral-raise');
    expect(raise?.carriedFrom).toEqual([curl?.id]);
    expect(setsOf({ workout: plan, constraints: emptyConstraints() }, curl?.id)).toBe(2);
  });

  it('takes the set back through the ease: at its floor, it stays at two', () => {
    const start: State = { workout: plan, constraints: { ...emptyConstraints(), carry } };
    const lighter = step(start, { type: 'lighter', muscle: 'biceps' });
    expect(setsOf(lighter, curl?.id)).toBe(2);
    const hard = step(lighter, { type: 'bad-start', low: true, lifts: [] });
    // The moved set was held back: the raise is down to its own three.
    expect(setsOf(hard, raise?.id)).toBe(3);
    expect(setsOf(hard, curl?.id)).toBe(2);
    expect(allEntries(hard.workout.blocks).some((entry) => entry.gave !== undefined)).toBe(false);
  });

  // The re-check: with the curl the lift in front, the day's next change plans the rest again, and
  // the rebuild settled the link itself, past the ease: three sets where the ease left two.
  const inFront = { ...completed, currentEntryId: curl?.id ?? null };
  const fromFront = (from: State, trigger: RecalibrationTrigger) => {
    const duration = trigger.type === 'duration' ? trigger.choice : 'default';
    const result = recalibrate({
      trigger,
      workout: from.workout,
      completed: inFront,
      lockedEntryIds: [],
      currentEntryId: inFront.currentEntryId,
      duration,
      profile: fourDays,
      location: GYM,
      loading: { missingPlates: [] },
      history,
      constraints: from.constraints,
      reason: 'review',
      timestamp: now,
    });
    if (!result.ok) throw new Error(result.error);
    return { workout: result.workout, constraints: result.constraints ?? from.constraints };
  };
  const lighterInFront = () =>
    fromFront(
      { workout: plan, constraints: { ...emptyConstraints(), carry } },
      { type: 'lighter', muscle: 'biceps' },
    );

  it('keeps the curl at its floor when a day made easier plans the rest again', () => {
    expect(setsOf(lighterInFront(), curl?.id)).toBe(2);
    const easier = fromFront(lighterInFront(), { type: 'intensity', direction: 'easier' });
    expect(setsOf(easier, curl?.id)).toBe(2);
  });

  it('keeps the curl at its floor when a shorter length fits the rest again', () => {
    const shorter = fromFront(lighterInFront(), { type: 'duration', choice: 45 });
    expect(setsOf(shorter, curl?.id)).toBe(2);
  });
});

describe('a pinned lift that gave a set, left at its floor', () => {
  // The re-check's second pass: Bigger upper body on four days. "Make it harder" plans the day again,
  // and the curl gives a set to the bench press. Both pinned, "Make it easier" leaves the curl at its
  // floor: it took its set home, and the bench press kept it too.
  const days: Weekday[] = ['mon', 'tue', 'thu', 'fri'];
  const base = lifter();
  const now = clockAt(21);
  type State = { workout: GeneratedWorkout; constraints: SessionConstraints };
  type Carry = NonNullable<SessionConstraints['carry']>;
  /** A day of the split owing so much, the changes made to it, and the lift that gave a set there. */
  const dayOf = (goal: 'upper-body' | 'v-taper', templateId: string, carry: Carry) => {
    const profile = withPhysiqueGoal(
      {
        ...base,
        schedule: { ...base.schedule, weeklyFrequency: days.length, availableDays: days },
      },
      goal,
    );
    const { history } = trainWeeks(profile, 2);
    const workout = generateWorkout({
      profile,
      location: GYM,
      history,
      now,
      duration: 'default',
      constraints: { carry, templateId },
    });
    const step = (from: State, trigger: RecalibrationTrigger): State => {
      const result = recalibrate({
        trigger,
        workout: from.workout,
        completed: emptyCompleted(),
        lockedEntryIds: [],
        currentEntryId: null,
        duration: 'default',
        profile,
        location: GYM,
        loading: { missingPlates: [] },
        history,
        constraints: from.constraints,
        reason: 'review',
        timestamp: now,
      });
      if (!result.ok) throw new Error(result.error);
      return { workout: result.workout, constraints: result.constraints ?? from.constraints };
    };
    const start: State = { workout, constraints: { ...emptyConstraints(), carry } };
    return { start, step };
  };
  const setsOf = (state: State, id: string | undefined) =>
    allEntries(state.workout.blocks)
      .find((entry) => entry.id === id)
      ?.sets.filter((set) => set.kind === 'working').length;
  /** The lift that gave a set, and the one that has it. */
  const movedIn = ({ workout }: State) => {
    const entries = allEntries(workout.blocks);
    const giver = entries.find((entry) => entry.gave !== undefined);
    return { giver, taker: entries.find((entry) => entry.id === giver?.gave?.to) };
  };
  const pinBoth = (state: State): RecalibrationTrigger[] =>
    Object.values(movedIn(state)).map((entry) => ({
      type: 'pin',
      entryId: entry?.id ?? '',
      pinned: true,
    }));

  // An upper day that owes the chest, and the arms so much that one of them spares a set.
  const upper = dayOf('upper-body', 'upper', { chest: 14, biceps: 5, triceps: 7.5 });
  const harder = upper.step(upper.start, { type: 'intensity', direction: 'harder' });
  const { giver: curl, taker: bench } = movedIn(harder);
  const easier = (from: State) =>
    [...pinBoth(harder), { type: 'intensity', direction: 'easier' } as const].reduce(
      upper.step,
      from,
    );

  it('the day: made harder, the curl gives the bench press a set', () => {
    expect(curl?.exerciseId).toBe('ez-bar-curl');
    expect(bench?.exerciseId).toBe('barbell-bench-press');
    expect(setsOf(harder, curl?.id)).toBe(2);
  });

  it('undoes the move at both ends: the bench press gives the set up too', () => {
    const moved = easier(harder);
    const unmovedDay = easier({ ...harder, workout: withMovesUndone(harder.workout) });
    expect(setsOf(moved, curl?.id)).toBe(setsOf(unmovedDay, curl?.id));
    expect(setsOf(moved, bench?.id)).toBe(setsOf(unmovedDay, bench?.id));
    expect(allEntries(moved.workout.blocks).some((entry) => entry.carriedFrom !== undefined)).toBe(
      false,
    );
    // Nor does what the physique changed of the plan name either of them.
    const shift = moved.workout.physiqueShift?.lifts ?? {};
    expect(harder.workout.physiqueShift?.lifts).toHaveProperty('ez-bar-curl');
    expect(shift).not.toHaveProperty('ez-bar-curl');
    expect(shift).not.toHaveProperty('barbell-bench-press');
  });

  it('... so the day made easier and back again is the day with no set moved', () => {
    // The V-taper's push day: the pushdown gives the lateral raise a set. Kept through the easier day,
    // it came back with the next change as the raise's own.
    const push = dayOf('v-taper', 'push-arms', {
      ...{ chest: 10, biceps: 3, triceps: 4, lats: 10 },
      'side-delts': 6,
    });
    const { giver, taker } = movedIn(push.start);
    expect([giver?.exerciseId, taker?.exerciseId]).toEqual([
      'cable-triceps-pushdown',
      'lateral-raise',
    ]);
    const back = (from: State) =>
      [
        ...pinBoth(push.start),
        { type: 'intensity', direction: 'easier' } as const,
        { type: 'intensity', direction: 'harder' } as const,
      ].reduce(push.step, from);
    const moved = back(push.start);
    const unmoved = back({ ...push.start, workout: withMovesUndone(push.start.workout) });
    const ids = allEntries(unmoved.workout.blocks).map((entry) => entry.id);
    expect(ids.map((id) => [id, setsOf(moved, id)])).toEqual(
      ids.map((id) => [id, setsOf(unmoved, id)]),
    );
  });
});

describe('a lift kept through a day made harder', () => {
  // The re-check's fuzz: the curl that gave a set, kept as the lift in front, was rebuilt to the
  // harder day's four from the two it kept, and the incline press that took the set was planned
  // again: the set then came back to the curl on top, five where with no set moved it had four.
  const days: Weekday[] = ['mon', 'tue', 'thu', 'fri'];
  const base = withPhysiqueGoal(lifter(), 'upper-body');
  const profile: UserProfile = {
    ...base,
    schedule: { ...base.schedule, weeklyFrequency: days.length, availableDays: days },
  };
  const { history } = trainWeeks(profile, 2);
  const now = clockAt(21);
  // An upper day that owes the upper chest, and the arms so much that each spares one set.
  const carry = { 'upper-chest': 14, biceps: 3, triceps: 6.5 };
  const plan = generateWorkout({
    profile,
    location: GYM,
    history,
    now,
    duration: 'default',
    constraints: { carry, templateId: 'upper' },
  });
  const unmoved = withMovesUndone(plan);
  const curl = allEntries(plan.blocks).find(
    (entry) => entry.exerciseId === 'ez-bar-curl' && entry.gave !== undefined,
  );
  const mate = plan.blocks
    .find((block) => block.entries.some((entry) => entry.id === curl?.id))
    ?.entries.find((entry) => entry.id !== curl?.id);
  const first = mate?.sets.find((set) => set.kind === 'working');
  const completed = {
    ...emptyCompleted(),
    startedAt: now,
    currentEntryId: curl?.id ?? null,
    sets: [
      {
        entryId: mate?.id ?? '',
        exerciseId: mate?.exerciseId ?? '',
        setIndex: first?.index ?? 0,
        kind: 'working' as const,
        reps: 10,
        weight: first?.targetWeight ?? null,
        rir: 2,
        completedAt: now,
      },
    ],
  };
  const harder = (workout: GeneratedWorkout) => {
    const result = recalibrate({
      trigger: { type: 'intensity', direction: 'harder' },
      workout,
      completed,
      lockedEntryIds: [],
      currentEntryId: completed.currentEntryId,
      duration: 'default',
      profile,
      location: GYM,
      loading: { missingPlates: [] },
      history,
      constraints: { ...emptyConstraints(), carry },
      reason: 'review',
      timestamp: now,
    });
    if (!result.ok) throw new Error(result.error);
    return result.workout;
  };
  const setsOf = (workout: GeneratedWorkout, id: string | undefined) =>
    allEntries(workout.blocks)
      .find((entry) => entry.id === id)
      ?.sets.filter((set) => set.kind === 'working').length;

  it('the day: a curl that gave a set, in front, paired with a lift begun', () => {
    expect(curl).toBeDefined();
    expect(mate?.exerciseId).toBe('lateral-raise');
    expect(setsOf(plan, curl?.id)).toBe(2);
    expect(setsOf(unmoved, curl?.id)).toBe(3);
  });

  it('a lift holding two moved sets, swapped with one of them done, gives back only the other', () => {
    // The incline press holds a set from the curl and one from the pushdown, after its own three.
    const incline = allEntries(plan.blocks).find(
      (entry) => entry.exerciseId === 'incline-dumbbell-press',
    )!;
    const from = incline.carriedFrom ?? [];
    expect(from).toHaveLength(2);
    const workingSets = incline.sets.filter((set) => set.kind === 'working');
    expect(workingSets).toHaveLength(5);
    // Its own three and the first moved set done; the second still to come.
    const done = {
      ...emptyCompleted(),
      startedAt: now,
      currentEntryId: incline.id,
      sets: workingSets.slice(0, 4).map((set) => ({
        entryId: incline.id,
        exerciseId: incline.exerciseId,
        setIndex: set.index,
        kind: 'working' as const,
        reps: 10,
        weight: set.targetWeight ?? null,
        rir: 2,
        completedAt: now,
      })),
    };
    const result = recalibrate({
      trigger: { type: 'replace', entryId: incline.id, exerciseId: 'incline-barbell-bench-press' },
      workout: plan,
      completed: done,
      lockedEntryIds: [],
      currentEntryId: done.currentEntryId,
      duration: 'default',
      profile,
      location: GYM,
      loading: { missingPlates: [] },
      history,
      constraints: { ...emptyConstraints(), carry },
      reason: 'review',
      timestamp: now,
    });
    if (!result.ok) throw new Error(result.error);
    const after = allEntries(result.workout.blocks);
    const byId = (id: string) => after.find((entry) => entry.id === id);
    // The set done stays moved; the one still to come goes back to the lift that gave it.
    expect(byId(incline.id)?.carriedFrom).toEqual([from[0]]);
    expect(byId(from[0]!)?.gave?.to).toBe(incline.id);
    expect(byId(from[1]!)?.gave).toBeUndefined();
    expect(setsOf(result.workout, from[1])).toBe((setsOf(plan, from[1]) ?? 0) + 1);
    expect(result.workout.explanation.fittingSteps.filter(isPhysiqueMoveLine)).toHaveLength(1);
  });

  it('counts the set the curl gave once: as many sets as with no set moved', () => {
    expect(setsOf(harder(plan), curl?.id)).toBe(setsOf(harder(unmoved), curl?.id));
    const total = (workout: GeneratedWorkout) =>
      allEntries(workout.blocks).reduce(
        (sum, entry) => sum + entry.sets.filter((set) => set.kind === 'working').length,
        0,
      );
    expect(total(harder(plan))).toBe(total(harder(unmoved)));
  });
});

describe('a lift the physique never changes', () => {
  it('keeps the main lift a Strength lifter has in rotation, whatever the physique names', () => {
    // The review: a Custom emphasis on the upper back took the day's main lift from the back squat
    // to the front squat, which lists the upper back as a secondary muscle.
    const strength: UserProfile = {
      ...lifter(),
      goals: { primary: 'strength', secondary: 'none' },
    };
    const picked = withPhysiqueGoal(strength, 'custom', ['upper-back']);
    const { history } = trainWeeks(strength, 3);
    const monday = clockAt(28);
    const plan = (profile: UserProfile) =>
      generateWorkout({ profile, location: GYM, history, now: monday, duration: 'default' });
    const emphasis = { 'upper-back': RULES.physiqueMain.value };
    expect(physiqueFit(requireExercise('front-squat'), emphasis)).toBeGreaterThan(
      physiqueFit(requireExercise('back-squat'), emphasis),
    );
    expect(plan(strength).templateId).toBe('full-body');
    const mainLift = (workout: GeneratedWorkout) => allEntries(workout.blocks)[0]!.exerciseId;
    expect(mainLift(plan(strength))).toBe('back-squat');
    expect(mainLift(plan(picked))).toBe('back-squat');
    expect(setsFor(plan(picked), 'glutes')).toBe(setsFor(plan(strength), 'glutes'));
  });

  it('nor for a lift of their own that gives the physique more, and takes nothing', () => {
    // As good a press as the bench press, with the upper chest worked as well: for any other slot the
    // V-taper would pick it.
    const press = {
      ...requireExercise('barbell-bench-press'),
      id: 'custom-low-incline-press',
      name: 'Low Incline Press',
      aliases: [],
      secondaryMuscles: ['front-delts', 'upper-chest'] as MuscleId[],
    };
    registerCustomExercises([press]);
    try {
      const strength: UserProfile = {
        ...lifter(),
        goals: { primary: 'strength', secondary: 'none' },
      };
      const shaped = withPhysiqueGoal(strength, 'v-taper');
      const mainLift = (profile: UserProfile) => {
        const plan = generateWorkout({
          profile,
          location: GYM,
          history: [],
          now: clockAt(7),
          duration: 'default',
          constraints: { templateId: 'upper' },
        });
        return allEntries(plan.blocks).find(({ role }) => role === 'primary-strength')?.exerciseId;
      };
      const fit = (exercise: CatalogExercise) => physiqueFit(exercise, physiqueEmphasis(shaped));
      expect(fit(press)).toBeGreaterThan(fit(requireExercise('barbell-bench-press')));
      expect(mainLift(strength)).toBe('barbell-bench-press');
      expect(mainLift(shaped)).toBe('barbell-bench-press');
    } finally {
      registerCustomExercises([]);
    }
  });
});

describe('the goals-and-time card for a muscle no session has a lift for', () => {
  it('says nothing of time for the obliques, which the full length trains no more', () => {
    // The review: Custom emphasis on the obliques brought the card at 45 minutes, "Obliques under 4
    // sets a week", where 60 minutes give them no more.
    const picked = withPhysiqueGoal(balanced, 'custom', ['obliques']);
    expect(priorityMuscles(picked)).toEqual(['obliques']);
    expect(sessionDose(picked, 'obliques')).toBe(0);
    const weeksAt45 = [8, 9, 11, 12, 15, 16, 18, 19, 22, 23, 25, 26].map((date) =>
      done(clockAt(date), 'barbell-bench-press', 3, 2, { plannedMinutes: 45 }),
    );
    // The card reads as it does with no physique (the major muscles, in this log of bench presses
    // alone), and never names the obliques.
    const card = goalsTimeReading(picked, weeksAt45, clockAt(28));
    expect(card).toEqual(goalsTimeReading(balanced, weeksAt45, clockAt(28)));
    expect(card?.muscles ?? []).not.toContain('obliques');
    // A muscle a session has a lift for is still named.
    const lats = withPhysiqueGoal(balanced, 'custom', ['obliques', 'lats']);
    expect(goalsTimeReading(lats, weeksAt45, clockAt(28))?.muscles).toEqual(['lats']);
  });
});

describe('the coach’s insights read the physique’s muscles', () => {
  it('says a small muscle the lifter picked is under its week, where the goals alone never weight it up', () => {
    // Six picked: each at the lesser share, the calves' weight 0.95, under the line the goals draw.
    const picked = withPhysiqueGoal(balanced, 'custom', [
      'chest',
      'lats',
      'quads',
      'glutes',
      'calves',
      'abs',
    ]);
    const sessions = [9, 12, 16, 19, 23, 26].map((date) =>
      done(clockAt(date), 'barbell-bench-press', 3, 2),
    );
    const calves = (profile: UserProfile) =>
      analyzeStrategy({
        history: sessions,
        profile,
        now: clockAt(27),
        fatigue: interpretFatigue(sessions, clockAt(27)),
      }).filter((insight) => insight.kind === 'coverage' && insight.muscle === 'calves');
    expect(calves(balanced)).toEqual([]);
    expect(calves(picked)).toHaveLength(1);
    expect(calves(picked)[0]?.headline).toBe('Calves is under its weekly target');
    // The coverage card marks them a priority muscle too.
    const row = (profile: UserProfile) =>
      muscleCoverage(sessions, profile, clockAt(27)).find((item) => item.muscle === 'calves')!;
    expect(row(balanced).priority).toBe(false);
    expect(row(picked).priority).toBe(true);
  });
});
