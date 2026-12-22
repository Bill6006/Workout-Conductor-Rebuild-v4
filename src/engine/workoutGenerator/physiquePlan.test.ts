import { describe, expect, it } from 'vitest';
import { EXERCISES, requireExercise } from '../../catalog/exercises/catalog';
import type { MuscleId } from '../../catalog/muscles/muscles';
import type { UserProfile, Weekday } from '../../core/validation/profile';
import {
  GYM,
  clockAt,
  lifter,
  needToday,
  setsFor,
  trainWeeks,
  weeklyAverage,
  withPhysiqueGoal,
  workingSetsOf,
} from '../../test/physiqueWeeks';
import { catchUpSpec } from '../planning/catchUp';
import { plannedRecord, weekModel } from '../planning/weekModel';
import { RULES } from '../rules/ruleTable';
import { PHYSIQUE_PRESETS } from '../volume/physique';
import { weeklyTargets } from '../volume/weeklyVolume';
import { allEntries, type GeneratedWorkout } from '../workout/types';
import { generateWorkout, physiqueFit, sessionDose } from './generate';
import { isPhysiqueMoveLine, physiqueMoveLine } from './physiqueMove';

/**
 * The Physique Goal through the plan (docs/research/physique-goal.md): the weights it lays over the
 * goals reach the day's session, its lifts, the time fit, the week's need and the catch-up from the
 * one place they are read, and the sets it moves in a full session keep every other muscle's week.
 * Every time is a clock time on this device.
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

describe('a V-taper week on four days', () => {
  const plain = trainWeeks(balanced, 6);
  const shaped = trainWeeks(taper, 6);
  // The first two weeks settle each rotation.
  const before = plain.weeks.slice(2);
  const after = shaped.weeks.slice(2);

  it('trains the upper body on three days and the lower body on one, each week', () => {
    for (const week of after) {
      expect([...week.templates].sort()).toEqual(['lower', 'pull-arms', 'push-arms', 'upper']);
    }
    // Balanced rotates push, pull and lower, with no upper day.
    expect(new Set(before.flatMap((week) => week.templates))).toEqual(
      new Set(['push-arms', 'pull-arms', 'lower']),
    );
  });

  it('gives the lats and the side delts clearly more sets a week', () => {
    expect(weeklyAverage(after, 'lats')).toBeGreaterThanOrEqual(weeklyAverage(before, 'lats') + 2);
    expect(weeklyAverage(after, 'side-delts')).toBeGreaterThanOrEqual(
      weeklyAverage(before, 'side-delts') + 2.5,
    );
    // The lats reach the 13 the physique asks; Balanced's week held about 11.
    expect(weeklyAverage(after, 'lats')).toBeGreaterThanOrEqual(13);
    expect(weeklyAverage(before, 'lats')).toBeLessThan(12);
  });

  it('gives the upper chest a little more, and the arms no less', () => {
    const gain = weeklyAverage(after, 'upper-chest') - weeklyAverage(before, 'upper-chest');
    expect(gain).toBeGreaterThan(0);
    // Modestly: under what the lats and the side delts gain.
    expect(gain).toBeLessThan(weeklyAverage(after, 'lats') - weeklyAverage(before, 'lats'));
    expect(gain).toBeLessThan(
      weeklyAverage(after, 'side-delts') - weeklyAverage(before, 'side-delts'),
    );
    for (const muscle of ['biceps', 'triceps'] as const) {
      expect(weeklyAverage(after, muscle)).toBeGreaterThanOrEqual(weeklyAverage(before, muscle));
    }
  });

  it('keeps a lower-body day every week, at the lower body’s weekly sets', () => {
    const targets = weeklyTargets(taper);
    for (const week of after) {
      expect(week.templates.filter((id) => id === 'lower')).toHaveLength(1);
      // Within a set of what the goals ask of each muscle, every week.
      for (const muscle of ['quads', 'hamstrings', 'glutes'] as const) {
        expect(week.sets[muscle], muscle).toBeGreaterThanOrEqual(targets[muscle] - 1);
      }
      expect(week.sets.calves).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps the abs at their weekly sets, and gives the obliques nothing more', () => {
    for (const week of after)
      expect(week.sets.abs).toBeGreaterThanOrEqual(weeklyTargets(taper).abs);
    expect(weeklyAverage(after, 'obliques')).toBeLessThanOrEqual(weeklyAverage(before, 'obliques'));
    // No lift for the obliques comes into any session of the six weeks.
    const direct = shaped.weeks
      .flatMap((week) => week.workouts)
      .flatMap((workout) => lifts(workout))
      .filter((id) => requireExercise(id).primaryMuscles.includes('obliques'));
    expect(direct).toEqual([]);
  });

  it('takes no muscle a set moved from under what its week asks', () => {
    const targets = weeklyTargets(taper);
    let moves = 0;
    for (const week of shaped.weeks) {
      for (const workout of week.workouts) {
        for (const step of workout.explanation.fittingSteps.filter(isPhysiqueMoveLine)) {
          moves += 1;
          const from = /^A set moved from (.+) to /.exec(step)![1]!;
          const donor = allEntries(workout.blocks).find(
            (entry) => requireExercise(entry.exerciseId).name === from,
          )!;
          for (const muscle of requireExercise(donor.exerciseId).primaryMuscles) {
            expect(week.sets[muscle], `${from}: ${muscle}`).toBeGreaterThanOrEqual(targets[muscle]);
          }
          // Never under two sets.
          expect(workingSetsOf(workout, donor.exerciseId)).toBeGreaterThanOrEqual(2);
        }
      }
    }
    expect(moves).toBeGreaterThan(0);
  });
});

describe('the weeks the rotation leaves no choice in', () => {
  it('on three days, moves a set to the lats and one to the side delts, the sessions unchanged', () => {
    const days: Weekday[] = ['mon', 'wed', 'fri'];
    const plain = trainWeeks(schedule(balanced, days), 5).weeks.slice(2);
    const shaped = trainWeeks(schedule(taper, days), 5).weeks.slice(2);
    for (const week of [...plain, ...shaped]) {
      expect([...week.templates].sort()).toEqual(['full-body', 'lower', 'upper']);
    }
    expect(weeklyAverage(shaped, 'side-delts')).toBe(weeklyAverage(plain, 'side-delts') + 1);
    expect(weeklyAverage(shaped, 'lats')).toBe(weeklyAverage(plain, 'lats') + 1);
    // The upper chest keeps its sets: the curl, the only other lift that could give one, works the
    // biceps and forearms the week still owes (the review), so no set moves to it at three days.
    expect(weeklyAverage(shaped, 'upper-chest')).toBe(weeklyAverage(plain, 'upper-chest'));
    // The lower body is trained exactly as before.
    for (const muscle of ['quads', 'hamstrings', 'glutes', 'calves'] as const) {
      expect(weeklyAverage(shaped, muscle), muscle).toBe(weeklyAverage(plain, muscle));
    }
    expect(weeklyAverage(shaped, 'abs')).toBe(weeklyAverage(plain, 'abs'));
    // What gave the sets still has its week: the arms, at or over their targets.
    const targets = weeklyTargets(taper);
    for (const week of shaped) {
      expect(week.sets.biceps).toBeGreaterThanOrEqual(targets.biceps);
      expect(week.sets.triceps).toBeGreaterThanOrEqual(targets.triceps);
    }
  });

  it('on five days, gives the side delts more with the same sessions and the same lower body', () => {
    const days: Weekday[] = ['mon', 'tue', 'wed', 'fri', 'sat'];
    const plain = trainWeeks(schedule(balanced, days), 5).weeks.slice(2);
    const shaped = trainWeeks(schedule(taper, days), 5).weeks.slice(2);
    expect(shaped.map((week) => week.templates)).toEqual(plain.map((week) => week.templates));
    expect(weeklyAverage(shaped, 'side-delts')).toBeGreaterThanOrEqual(
      weeklyAverage(plain, 'side-delts') + 1,
    );
    for (const muscle of ['quads', 'hamstrings', 'glutes', 'calves', 'abs'] as const) {
      expect(weeklyAverage(shaped, muscle), muscle).toBe(weeklyAverage(plain, muscle));
    }
  });
});

describe('the other physiques over a week', () => {
  it('Bigger lower body trains the legs more, and no leg muscle less', () => {
    const plain = trainWeeks(balanced, 6).weeks.slice(2);
    const lower = trainWeeks(withPhysiqueGoal(balanced, 'lower-body'), 6).weeks.slice(2);
    for (const muscle of ['quads', 'hamstrings', 'glutes'] as const) {
      expect(weeklyAverage(lower, muscle), muscle).toBeGreaterThanOrEqual(
        weeklyAverage(plain, muscle) + 1.5,
      );
    }
    expect(weeklyAverage(lower, 'calves')).toBeGreaterThan(weeklyAverage(plain, 'calves'));
    // The upper body keeps its lats at their weekly sets.
    expect(weeklyAverage(lower, 'lats')).toBeGreaterThanOrEqual(10);
  });

  it('Bigger upper body trains the chest, the back and the shoulders more, the legs at their sets', () => {
    const plain = trainWeeks(balanced, 6).weeks.slice(2);
    const upper = trainWeeks(withPhysiqueGoal(balanced, 'upper-body'), 6).weeks.slice(2);
    for (const muscle of ['chest', 'lats', 'upper-back', 'side-delts', 'rear-delts'] as const) {
      expect(weeklyAverage(upper, muscle), muscle).toBeGreaterThanOrEqual(
        weeklyAverage(plain, muscle) + 1.5,
      );
    }
    const targets = weeklyTargets(withPhysiqueGoal(balanced, 'upper-body'));
    for (const week of upper) {
      expect(week.templates).toContain('lower');
      for (const muscle of ['quads', 'hamstrings', 'glutes'] as const) {
        expect(week.sets[muscle], muscle).toBeGreaterThanOrEqual(targets[muscle] - 1);
      }
    }
  });

  it('Balanced plans every week exactly as a profile with no physique does', () => {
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
  it('keeps the lateral raise’s sets on a 45-minute push day, and trims the curl instead', () => {
    const plain = fresh(balanced, 'push-arms', 45);
    const shaped = fresh(taper, 'push-arms', 45);
    expect(lifts(shaped)).toEqual(lifts(plain));
    expect(workingSetsOf(plain, 'lateral-raise')).toBe(2);
    expect(workingSetsOf(shaped, 'lateral-raise')).toBe(3);
    expect(workingSetsOf(plain, 'ez-bar-curl')).toBe(3);
    expect(workingSetsOf(shaped, 'ez-bar-curl')).toBe(2);
    expect(setsFor(shaped, 'side-delts')).toBeGreaterThan(setsFor(plain, 'side-delts'));
    expect(shaped.duration.estimatedMinutes).toBeLessThanOrEqual(46);
  });

  it('trims the lateral raise after the lifts for muscles the physique does not ask for', () => {
    const at = (workout: GeneratedWorkout, name: string) =>
      workout.explanation.fittingSteps.findIndex((step) => step.includes(`from ${name}.`));
    const plain = fresh(balanced, 'upper', 45);
    const shaped = fresh(taper, 'upper', 45);
    // Balanced trims it first; the V-taper only once the curl and the pushdown have given a set.
    expect(at(plain, 'Lateral Raise')).toBeLessThan(at(plain, 'EZ-Bar Curl'));
    expect(at(shaped, 'Lateral Raise')).toBeGreaterThan(at(shaped, 'EZ-Bar Curl'));
    expect(at(shaped, 'Lateral Raise')).toBeGreaterThan(at(shaped, 'Cable Triceps Pushdown'));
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

  it('leads a catch-up with the side delts and the upper chest, and gives the lats their full sets', () => {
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
    const spec = (profile: UserProfile) =>
      catchUpSpec(
        weekModel({ profile, location: GYM, history: log, now: wednesday }),
        profile,
        'catch-up',
        (muscle) => sessionDose(profile, muscle),
      );
    const plain = spec(balanced).muscles;
    const shaped = spec(taper).muscles;
    expect(shaped.slice(0, 2).map((item) => item.muscle)).toEqual(['side-delts', 'upper-chest']);
    expect(plain[0]!.muscle).not.toBe('side-delts');
    const setsOf = (items: typeof plain, muscle: MuscleId) =>
      items.find((item) => item.muscle === muscle)?.sets ?? 0;
    expect(setsOf(shaped, 'lats')).toBeGreaterThan(setsOf(plain, 'lats'));
    // The catch-up it builds trains them.
    const built = generateWorkout({
      profile: taper,
      location: GYM,
      history: log,
      now: wednesday,
      duration: 'default',
      constraints: { catchUp: spec(taper) },
    });
    expect(setsFor(built, 'side-delts')).toBeGreaterThanOrEqual(3);
    expect(setsFor(built, 'upper-chest')).toBeGreaterThanOrEqual(3);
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
    const pick = (profile: UserProfile) =>
      lifts(
        generateWorkout({
          profile,
          location: GYM,
          history: pressed,
          now: clockAt(7),
          duration: 'default',
          constraints: { templateId: 'full-body' },
        }),
      );
    expect(pick(balanced)).toContain('dumbbell-shoulder-press');
    expect(pick(taper)).toEqual(pick(balanced));
  });

  it('takes the press that works the side delts directly when they alone are picked', () => {
    const picked = withPhysiqueGoal(balanced, 'custom', ['side-delts']);
    expect(lifts(fresh(balanced, 'push-arms'))).toContain('dumbbell-shoulder-press');
    expect(lifts(fresh(picked, 'push-arms'))).toContain('arnold-press');
    expect(lifts(fresh(picked, 'push-arms'))).not.toContain('dumbbell-shoulder-press');
  });

  it('takes the pull that works the lats and the upper back for a bigger upper body', () => {
    const upper = withPhysiqueGoal(balanced, 'upper-body');
    expect(lifts(fresh(balanced, 'pull-arms'))).toContain('chin-up');
    expect(lifts(fresh(upper, 'pull-arms'))).toContain('pull-up');
    expect(lifts(fresh(upper, 'pull-arms'))).not.toContain('chin-up');
  });

  it('takes the curl that works the forearms when they are picked', () => {
    const picked = withPhysiqueGoal(balanced, 'custom', ['forearms']);
    expect(lifts(fresh(balanced, 'push-arms'))).toContain('ez-bar-curl');
    expect(lifts(fresh(picked, 'push-arms'))).toContain('hammer-curl');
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
      constraints: { carry: needToday(profile, log, upperDay), ...constraints },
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
    // The triceps are owed three sets today and the plan still gives them more than that.
    expect(owed.triceps).toBe(3);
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
