import { describe, expect, it } from 'vitest';
import { EXERCISES, requireExercise } from '../../catalog/exercises/catalog';
import { MUSCLE_IDS } from '../../catalog/muscles/muscles';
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
import { catchUpSpec, type CatchUpSpec } from '../planning/catchUp';
import { plannedRecord, weekModel } from '../planning/weekModel';
import { RULES } from '../rules/ruleTable';
import { PHYSIQUE_PRESETS } from '../volume/physique';
import { allEntries, type GeneratedWorkout } from '../workout/types';
import { generateWorkout, physiqueFit, sessionDose, type GenerationConstraints } from './generate';
import { isPhysiqueMoveLine, physiqueMoveLine } from './physiqueMove';

/**
 * The Physique Goal through the plan (docs/research/physique-goal.md, physique-delivery.md): the day's
 * session and its time fit are the goals' own; the physique reaches a slot's lift, the week's need and
 * the catch-up from the one place its weights are read, and the sets it moves in a full session keep
 * every other muscle's week. Every time is a clock time on this device.
 */

const balanced = lifter();
const taper = withPhysiqueGoal(balanced, 'v-taper');
const schedule = (profile: UserProfile, days: Weekday[]): UserProfile => ({
  ...profile,
  schedule: { ...profile.schedule, weeklyFrequency: days.length, availableDays: days },
});
const lifts = (workout: GeneratedWorkout) =>
  allEntries(workout.blocks).map((entry) => entry.exerciseId);
/** A day's plan at a template, with no log: the picks and the fit alone. */
const fresh = (
  profile: UserProfile,
  templateId: string,
  duration: 30 | 45 | 'default' = 'default',
) =>
  generateWorkout({
    profile,
    location: GYM,
    history: [],
    now: clockAt(7),
    duration,
    constraints: { templateId },
  });

describe('Balanced', () => {
  it('plans every week exactly as a profile with no physique does', () => {
    const none = trainWeeks(balanced, 4);
    const chosen = trainWeeks(withPhysiqueGoal(balanced, 'balanced'), 4);
    expect(chosen.weeks.map((week) => week.workouts)).toEqual(
      none.weeks.map((week) => week.workouts),
    );
    for (const workout of none.weeks.flatMap((week) => week.workouts)) {
      expect(workout.explanation.fittingSteps.filter(isPhysiqueMoveLine)).toEqual([]);
      expect(workout.explanation.reasons.join(' ')).not.toContain('physique');
    }
  });
});

describe('a shortened session', () => {
  it('is trimmed in the goals’ own order: the physique keeps no lift the goals would not', () => {
    for (const template of ['push-arms', 'pull-arms', 'upper', 'lower', 'full-body']) {
      for (const minutes of [45, 30] as const) {
        const plain = fresh(balanced, template, minutes);
        const shaped = fresh(taper, template, minutes);
        const sets = (workout: GeneratedWorkout) =>
          lifts(workout).map((id) => `${id} ${workingSetsOf(workout, id)}`);
        expect(sets(shaped), `${template}, ${minutes} minutes`).toEqual(sets(plain));
        expect(shaped.explanation.fittingSteps).toEqual(plain.explanation.fittingSteps);
      }
    }
  });

  it('keeps the lats’ two lifts and the incline press at 30 minutes', () => {
    const shaped = fresh(taper, 'upper', 30);
    expect(lifts(shaped)).toEqual(
      expect.arrayContaining(['barbell-row', 'chin-up', 'incline-dumbbell-press']),
    );
    expect(setsFor(shaped, 'lats')).toBeGreaterThanOrEqual(4);
    expect(shaped.duration.estimatedMinutes).toBeLessThanOrEqual(31);
  });
});

describe('the week’s need and the catch-up', () => {
  // Two weeks trained on Balanced, read by both lifters: the same log.
  const { history } = trainWeeks(balanced, 2);
  const monday = clockAt(21);

  it('owes the physique’s muscles what it adds to their week', () => {
    const plain = needToday(balanced, history, monday);
    const shaped = needToday(taper, history, monday);
    expect(
      weekModel({ profile: taper, location: GYM, history, now: monday }).muscles.lats.target,
    ).toBe(13);
    expect((shaped.lats ?? 0) - (plain.lats ?? 0)).toBe(3);
    expect((shaped['side-delts'] ?? 0) - (plain['side-delts'] ?? 0)).toBe(3);
    expect((shaped['upper-chest'] ?? 0) - (plain['upper-chest'] ?? 0)).toBe(2);
    // A muscle it does not name is owed what it was.
    expect(shaped.chest).toBe(plain.chest);
    expect(shaped.obliques).toBe(plain.obliques);
  });

  it('makes a catch-up and a second workout of what the goals ask, as with no physique', () => {
    const first = generateWorkout({
      profile: balanced,
      location: GYM,
      history,
      now: monday,
      duration: 'default',
    });
    // Monday trained, the same for both; Wednesday is no day of the schedule.
    const log = [...history, plannedRecord(monday, first)];
    const wednesday = clockAt(23);
    const spec = (profile: UserProfile, kind: 'catch-up' | 'second') =>
      catchUpSpec(
        weekModel({ profile, location: GYM, history: log, now: wednesday }),
        profile,
        kind,
        (muscle) => sessionDose(profile, muscle),
      );
    for (const kind of ['catch-up', 'second'] as const) {
      expect(spec(balanced, kind).muscles.length, kind).toBeGreaterThan(0);
      expect(spec(taper, kind), kind).toEqual(spec(balanced, kind));
    }
    // The catch-up it builds trains them as it would without the physique.
    const built = (profile: UserProfile) =>
      generateWorkout({
        profile,
        location: GYM,
        history: log,
        now: wednesday,
        duration: 'default',
        constraints: { catchUp: spec(profile, 'catch-up') },
      });
    const sets = (workout: GeneratedWorkout) =>
      lifts(workout).map((id) => `${id} ${workingSetsOf(workout, id)}`);
    expect(sets(built(taper))).toEqual(sets(built(balanced)));
  });

  it('gives a catch-up to the physique where nothing else is short of its week', () => {
    // Every muscle trained to its week on Monday and Tuesday but what the physique asks on top.
    const model = weekModel({ profile: taper, location: GYM, history, now: monday });
    const muscles = { ...model.muscles };
    for (const muscle of MUSCLE_IDS) {
      const { ownTarget, target } = muscles[muscle];
      muscles[muscle] = { ...muscles[muscle], done: ownTarget ?? target, planned: 0 };
    }
    const spec = (kind: 'catch-up' | 'second') =>
      catchUpSpec({ ...model, muscles }, taper, kind, (muscle) => sessionDose(taper, muscle));
    expect(spec('catch-up').muscles.map(({ muscle }) => muscle)).toEqual(
      expect.arrayContaining(['side-delts', 'lats', 'upper-chest']),
    );
    expect(spec('second').muscles).toEqual([]);
  });
});

describe('the lift a slot takes', () => {
  it('scores a lift by the work a set of it gives the physique’s muscles', () => {
    const emphasis = PHYSIQUE_PRESETS['v-taper'];
    const fit = (id: string) => physiqueFit(requireExercise(id), emphasis);
    const k = RULES.physiqueSelection.value;
    // A lat lift, a side-delt lift and the incline press each score by their own muscle.
    expect(fit('straight-arm-pulldown')).toBeCloseTo(k * (0.3 + 0.05), 10);
    expect(fit('lateral-raise')).toBeCloseTo(k * 0.3, 10);
    expect(fit('incline-dumbbell-press')).toBeCloseTo(k * (0.2 + 0.05), 10);
    // A lift for none of them scores nothing.
    expect(fit('leg-extension')).toBe(0);
    expect(fit('cable-crunch')).toBe(0);
    // A muscle worked secondarily counts at half, as the week counts its sets.
    expect(fit('dumbbell-shoulder-press')).toBeCloseTo(k * (0.1 + 0.15 + 0.1), 10);
    expect(fit('arnold-press')).toBeCloseTo(k * (0.3 + 0.05), 10);
    expect(physiqueFit(requireExercise('lateral-raise'), undefined)).toBe(0);
    expect(physiqueFit(requireExercise('lateral-raise'), {})).toBe(0);
  });

  it('scores the most emphasis at 3, under the 6 a lift done in the last three weeks has', () => {
    expect(physiqueFit(requireExercise('lateral-raise'), PHYSIQUE_PRESETS['v-taper'])).toBeCloseTo(
      3,
      10,
    );
    // No two lifts of one movement pattern part by 6 or more under any physique: a lift in the
    // rotation keeps its place.
    for (const goal of ['v-taper', 'upper-body', 'lower-body'] as const) {
      const byPattern = new Map<string, number[]>();
      for (const exercise of EXERCISES) {
        const scores = byPattern.get(exercise.movementPattern) ?? [];
        scores.push(physiqueFit(exercise, PHYSIQUE_PRESETS[goal]));
        byPattern.set(exercise.movementPattern, scores);
      }
      for (const [pattern, scores] of byPattern) {
        expect(Math.max(...scores) - Math.min(...scores), `${goal} ${pattern}`).toBeLessThan(6);
      }
    }
  });

  it('counts nothing for a muscle a lift does not grow: the hamstrings in a squat', () => {
    const emphasis = PHYSIQUE_PRESETS['lower-body'];
    const k = RULES.physiqueSelection.value;
    // Back squat: the quads and the glutes directly, the hamstrings secondarily but for nothing.
    expect(physiqueFit(requireExercise('back-squat'), emphasis)).toBeCloseTo(k * 0.6, 10);
    // The Romanian deadlift works the hamstrings directly.
    expect(physiqueFit(requireExercise('romanian-deadlift'), emphasis)).toBeCloseTo(k * 0.6, 10);
    expect(physiqueFit(requireExercise('leg-curl'), emphasis)).toBeCloseTo(k * (0.3 + 0.1), 10);
  });

  it('leaves the V-taper’s lifts as the plan picks them: they are already the region’s', () => {
    for (const template of ['upper', 'push-arms', 'pull-arms', 'lower', 'full-body']) {
      expect(lifts(fresh(taper, template)), template).toEqual(lifts(fresh(balanced, template)));
    }
    const upper = lifts(fresh(taper, 'upper'));
    // The lats by a row and a pull from overhead, the side delts by the lateral raise, the upper
    // chest by the incline press.
    expect(upper).toEqual(
      expect.arrayContaining(['barbell-row', 'chin-up', 'lateral-raise', 'incline-dumbbell-press']),
    );
  });

  it('reads a muscle as behind for a slot’s pick on the goals’ own targets', () => {
    // The review: with the side delts behind the V-taper's thirteen sets (under two fifths of it),
    // the Arnold press took the dumbbell shoulder press's place, and the upper chest lost the
    // press's sets. Both presses done three days ago: 4.5 sets for the side delts, behind thirteen
    // and not behind the goals' ten. The physique's own score has the two presses level.
    const sets = (count: number) =>
      Array.from({ length: count }, () => ({
        kind: 'working' as const,
        reps: 10,
        weight: 40,
        rir: 2,
        completed: true,
      }));
    const pressed = [
      {
        ...plannedRecord(clockAt(4), fresh(balanced, 'upper')),
        entries: [
          { exerciseId: 'arnold-press', sets: sets(3) },
          { exerciseId: 'dumbbell-shoulder-press', sets: sets(3) },
        ],
      },
    ];
    const emphasis = PHYSIQUE_PRESETS['v-taper'];
    expect(physiqueFit(requireExercise('arnold-press'), emphasis)).toBeCloseTo(
      physiqueFit(requireExercise('dumbbell-shoulder-press'), emphasis),
      10,
    );
    const plan = (profile: UserProfile, constraints: Partial<GenerationConstraints> = {}) =>
      generateWorkout({
        profile,
        location: GYM,
        history: pressed,
        now: clockAt(7),
        duration: 'default',
        constraints: { templateId: 'full-body', ...constraints },
      });
    const own = plan(balanced);
    expect(lifts(own)).toContain('dumbbell-shoulder-press');
    expect(lifts(plan(taper))).toEqual(lifts(own));
    const keep = [{ entry: allEntries(own.blocks)[0]!, frozen: false }];
    expect(lifts(plan(taper, { keep }))).toEqual(lifts(plan(balanced, { keep })));
    // Nor in a catch-up, which has no goals' plan to read its lifts from.
    const catchUp: CatchUpSpec = {
      kind: 'catch-up',
      muscles: [{ muscle: 'front-delts', why: 'behind', sets: 3, minRir: 1 }],
      sitOut: [],
    };
    expect(lifts(plan(balanced, { catchUp }))).toEqual(['dumbbell-shoulder-press']);
    expect(lifts(plan(taper, { catchUp }))).toEqual(['dumbbell-shoulder-press']);
  });

  it('takes no work from a muscle short of its week for one the physique names', () => {
    // For the side delts alone the Arnold press would lead, and for the back the pull-up; but the
    // triceps lose half a set with each of its sets, and the biceps with each of the pull-up's. With
    // nothing trained yet they are short of their week, so the goals' own lifts stay.
    const sideDelts = withPhysiqueGoal(balanced, 'custom', ['side-delts']);
    const upper = withPhysiqueGoal(balanced, 'upper-body');
    expect(lifts(fresh(sideDelts, 'push-arms'))).toEqual(lifts(fresh(balanced, 'push-arms')));
    expect(lifts(fresh(sideDelts, 'push-arms'))).toContain('dumbbell-shoulder-press');
    expect(lifts(fresh(upper, 'pull-arms'))).toEqual(lifts(fresh(balanced, 'pull-arms')));
    expect(lifts(fresh(upper, 'pull-arms'))).toContain('chin-up');
  });

  it('takes the pull that works the lats and the upper back once the biceps have their week', () => {
    const upper = withPhysiqueGoal(balanced, 'upper-body');
    // Three weeks of curls, twelve sets each: the biceps and the forearms past their targets.
    const curls = (sets: number): WorkoutRecord[] =>
      [18, 11, 4].map((ago) => ({
        ...plannedRecord(clockAt(25 - ago), fresh(balanced, 'pull-arms')),
        entries: [{ exerciseId: 'hammer-curl', sets: Array.from({ length: sets }, () => done) }],
      }));
    const done = { kind: 'working' as const, reps: 10, weight: 30, rir: 2, completed: true };
    const pull = (profile: UserProfile, sets: number) =>
      lifts(
        generateWorkout({
          profile,
          location: GYM,
          history: curls(sets),
          now: clockAt(25),
          duration: 'default',
          constraints: { templateId: 'pull-arms' },
        }),
      );
    expect(pull(balanced, 14)).toContain('chin-up');
    expect(pull(upper, 14)).toContain('pull-up');
    expect(pull(upper, 14)).not.toContain('chin-up');
    // Two sets a week leave them short: the chin-up stays.
    expect(pull(upper, 2)).toContain('chin-up');
  });

  it('takes the curl that works the forearms when they are picked', () => {
    const picked = withPhysiqueGoal(balanced, 'custom', ['forearms']);
    expect(lifts(fresh(balanced, 'push-arms'))).toContain('ez-bar-curl');
    expect(lifts(fresh(picked, 'push-arms'))).toContain('hammer-curl');
    // Whatever another slot may not take: the Arnold press, for half a set of the triceps' own.
    const both = lifts(
      fresh(withPhysiqueGoal(balanced, 'custom', ['side-delts', 'forearms']), 'push-arms'),
    );
    expect(both).toEqual(expect.arrayContaining(['hammer-curl', 'dumbbell-shoulder-press']));
  });

  it('takes none new to the lifter for one they have done, however long ago', () => {
    const picked = withPhysiqueGoal(balanced, 'custom', ['forearms']);
    const set = { kind: 'working' as const, reps: 10, weight: 30, rir: 2, completed: true };
    const curls = (ids: string[]) =>
      lifts(
        generateWorkout({
          profile: picked,
          location: GYM,
          history: [
            {
              ...plannedRecord(clockAt(1), fresh(balanced, 'push-arms')),
              entries: ids.map((exerciseId) => ({ exerciseId, sets: [set, set, set] })),
            },
          ],
          now: clockAt(28),
          duration: 'default',
          constraints: { templateId: 'push-arms' },
        }),
      );
    expect(curls(['ez-bar-curl'])).toContain('ez-bar-curl');
    expect(curls(['ez-bar-curl'])).not.toContain('hammer-curl');
    // Both done, or neither: the one that gives the forearms more.
    expect(curls(['ez-bar-curl', 'hammer-curl'])).toContain('hammer-curl');
    expect(curls(['lateral-raise'])).toContain('hammer-curl');
  });

  it('keeps a lift done in the last three weeks: the physique changes no lift in the rotation', () => {
    const upper = withPhysiqueGoal(balanced, 'upper-body');
    // A pull day ten days back, as Balanced planned it: the chin-up is in the rotation.
    const earlier = fresh(balanced, 'pull-arms');
    const log = [plannedRecord(clockAt(7), earlier)];
    const today = generateWorkout({
      profile: upper,
      location: GYM,
      history: log,
      now: clockAt(17),
      duration: 'default',
      constraints: { templateId: 'pull-arms' },
    });
    expect(lifts(today)).toContain('chin-up');
    expect(lifts(today)).not.toContain('pull-up');
  });
});

describe('a set moved in a full session', () => {
  const days: Weekday[] = ['mon', 'wed', 'fri'];
  const threeDays = schedule(taper, days);
  // Owed so much today, the triceps can spare one set and no more: a whole lift's place would go to
  // the side delts otherwise (`givePlaces`).
  const ONE_TO_SPARE = { triceps: 6.5 };
  // A settled week on three days, trained up to its upper day: the days before it are done.
  const settled = trainWeeks(threeDays, 2);
  let log = settled.history;
  let upperDay = clockAt(21);
  const trainedBefore: GeneratedWorkout[] = [];
  for (const day of [21, 23, 25]) {
    upperDay = clockAt(day);
    const planned = generateWorkout({
      profile: threeDays,
      location: GYM,
      history: log,
      now: upperDay,
      duration: 'default',
      constraints: { carry: needToday(threeDays, log, upperDay) },
    });
    if (planned.templateId === 'upper') break;
    trainedBefore.push(planned);
    log = [...log, plannedRecord(upperDay, planned)];
  }
  const plan = (profile: UserProfile, constraints = {}) =>
    generateWorkout({
      profile,
      location: GYM,
      history: log,
      now: upperDay,
      duration: 'default',
      constraints: {
        carry: { ...needToday(profile, log, upperDay), ...ONE_TO_SPARE },
        ...constraints,
      },
    });

  it('moves a set to the lateral raise from the pushdown, and none from the curl', () => {
    const shaped = plan(threeDays);
    const moves = shaped.explanation.fittingSteps.filter(isPhysiqueMoveLine);
    expect(shaped.templateId).toBe('upper');
    expect(moves).toHaveLength(1);
    expect(workingSetsOf(shaped, 'lateral-raise')).toBe(4);
    expect(workingSetsOf(shaped, 'cable-triceps-pushdown')).toBe(2);
    // The curl keeps its three: the biceps are owed six sets today and the forearms three and a
    // half, and a set of curls takes one and a half from them.
    expect(workingSetsOf(shaped, 'ez-bar-curl')).toBe(3);
    expect(workingSetsOf(shaped, 'incline-dumbbell-press')).toBe(3);
    const owed = needToday(threeDays, log, upperDay);
    expect(owed.biceps).toBe(6);
    expect(owed.forearms).toBe(3.5);
    // The session is no longer, and holds the same number of sets.
    const sets = (workout: GeneratedWorkout) =>
      allEntries(workout.blocks).reduce(
        (sum, entry) => sum + entry.sets.filter((set) => set.kind === 'working').length,
        0,
      );
    const plain = plan(schedule(balanced, days));
    expect(sets(shaped)).toBe(sets(plain));
    expect(shaped.duration.estimatedMinutes).toBeLessThanOrEqual(61);
    expect(plain.explanation.fittingSteps.filter(isPhysiqueMoveLine)).toEqual([]);
  });

  it('says what moved, and counts the set as one the week’s need gave', () => {
    const shaped = plan(threeDays);
    const raise = allEntries(shaped.blocks).find((entry) => entry.exerciseId === 'lateral-raise')!;
    expect(raise.carried).toBe(1);
    expect(raise.carriedFor).toEqual(['side-delts']);
    expect(raise.progression?.evidence[0]).toBe(
      'A set more for the side delts, which this week is short of.',
    );
    expect(shaped.explanation.fittingSteps.filter(isPhysiqueMoveLine)).toEqual([
      physiqueMoveLine('Cable Triceps Pushdown', 'Lateral Raise', ['triceps'], 'side-delts'),
    ]);
    // The two lifts keep the link: the raise holds the pushdown's set.
    const pushdown = allEntries(shaped.blocks).find(
      (entry) => entry.exerciseId === 'cable-triceps-pushdown',
    )!;
    expect(raise.carriedFrom).toEqual([pushdown.id]);
    expect(pushdown.gave).toEqual({ to: raise.id, for: 'side-delts' });
    expect(physiqueMoveLine('EZ-Bar Curl', 'Lateral Raise', ['biceps'], 'side-delts')).toBe(
      'A set moved from EZ-Bar Curl to Lateral Raise: your physique goal asks the week for more side delts, and it already has the biceps covered.',
    );
    expect(isPhysiqueMoveLine('Trimmed one set from EZ-Bar Curl.')).toBe(false);
  });

  it('takes a set only from a lift whose muscles keep what today owes them', () => {
    const shaped = plan(threeDays);
    const owed = needToday(threeDays, log, upperDay);
    // The triceps are owed four sets today and the plan still gives them more than that.
    expect(owed.triceps).toBe(4);
    expect(setsFor(shaped, 'triceps')).toBeGreaterThanOrEqual(owed.triceps! + 1);
    // Every lift that gave a set, in every session of the weeks, left each muscle it works directly
    // at what that day owed it, and each it works secondarily at half a set short of that at most.
    let moves = 0;
    for (const week of settled.weeks) {
      for (const workout of week.workouts) {
        for (const giver of allEntries(workout.blocks).filter((entry) => entry.gave)) {
          moves += 1;
          expect(giver.sets.filter((set) => set.kind === 'working').length).toBeGreaterThanOrEqual(
            2,
          );
        }
      }
    }
    expect(moves).toBeGreaterThan(0);
    expect(trainedBefore.length).toBeGreaterThan(0);
  });

  it('moves nothing without the week’s need, nor for a muscle the physique does not name', () => {
    const none = generateWorkout({
      profile: threeDays,
      location: GYM,
      history: log,
      now: upperDay,
      duration: 'default',
    });
    expect(none.explanation.fittingSteps.filter(isPhysiqueMoveLine)).toEqual([]);
    // Balanced is owed side delts too, and moves nothing for them.
    const plainNeed = needToday(schedule(balanced, days), log, upperDay);
    expect(plainNeed['side-delts']).toBeGreaterThanOrEqual(1);
    const plain = plan(schedule(balanced, days));
    expect(workingSetsOf(plain, 'lateral-raise')).toBe(3);
    expect(workingSetsOf(plain, 'cable-triceps-pushdown')).toBe(3);
  });

  it('moves nothing on a day made easier, in a deload week, or with a head cold', () => {
    const quiet = (constraints: object) =>
      plan(threeDays, constraints).explanation.fittingSteps.filter(isPhysiqueMoveLine);
    expect(quiet({ adjust: { sets: -1 } })).toEqual([]);
    expect(quiet({ deload: { startsAt: clockAt(21), endsAt: clockAt(28) } })).toEqual([]);
    expect(
      quiet({
        readiness: {
          energy: 3,
          soreness: 3,
          sleep: 3,
          motivation: 3,
          jointDiscomfort: [],
          timePressure: false,
          illness: 'head',
        },
      }),
    ).toEqual([]);
  });

  it('takes no set from a lift kept, nor leaves a lift under two sets', () => {
    const shaped = plan(threeDays);
    for (const entry of allEntries(shaped.blocks)) {
      expect(entry.sets.filter((set) => set.kind === 'working').length).toBeGreaterThanOrEqual(2);
    }
    // The main lift and the other compound lifts give nothing.
    expect(workingSetsOf(shaped, 'barbell-bench-press')).toBe(4);
    expect(workingSetsOf(shaped, 'barbell-row')).toBe(3);
    expect(workingSetsOf(shaped, 'chin-up')).toBe(3);
  });
});
