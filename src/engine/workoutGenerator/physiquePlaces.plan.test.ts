import { describe, expect, it } from 'vitest';
import { allExercises, requireExercise } from '../../catalog/exercises/catalog';
import type { MuscleId } from '../../catalog/muscles/muscles';
import { addLocalDays } from '../../core/time/localDate';
import type { UserProfile, Weekday } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import {
  GYM,
  lifter,
  onDays,
  plannedWeeks,
  setsFor,
  withPhysiqueGoal,
  workingSetsOf,
  type PlannedDay,
} from '../../test/physiqueWeeks';
import { physiqueEmphasis, withoutPhysique } from '../volume/physique';
import {
  computeExposure,
  computeMusclePriorities,
  computeWeeklyVolume,
  weeklyTargets,
} from '../volume/weeklyVolume';
import { asTheGoalsHadIt } from '../volume/physiqueShift';
import type { CatchUpSpec } from '../planning/catchUp';
import type { LastingSwap } from '../planning/lastingSwaps';
import { allEntries, type GeneratedWorkout, type PlaceGiven } from '../workout/types';
import { GeneratedWorkoutSchema } from '../workout/workoutSchema';
import { emptyCompleted, emptyConstraints, recalibrate } from '../recalibration/recalibrate';
import type {
  CompletedWork,
  RecalibrationRequest,
  RecalibrationTrigger,
} from '../recalibration/types';
import { recoveryWindows, tooSoonToday } from '../recovery/recovery';
import {
  carryGate,
  generateWorkout,
  physiqueFit,
  type GenerationConstraints,
  type PrescriptionAdjustment,
} from './generate';
import { isPhysiqueMoveLine } from './physiqueMove';
import { keepsWork } from './physiqueSpare';

/**
 * What the Physique Goal takes of a day and gives it, on the plans the app builds over whole weeks
 * (docs/research/physique-delivery.md). The rule for a place alone is in physiquePlace.test.ts.
 * Synthetic data only.
 */

const THREE: Weekday[] = ['mon', 'wed', 'fri'];
const FOUR: Weekday[] = ['mon', 'tue', 'thu', 'fri'];
const FIVE: Weekday[] = ['mon', 'tue', 'wed', 'fri', 'sat'];
const WORK_WEEK: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
const SIX: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
type Goals = UserProfile['goals'];
const MUSCLE: Goals = { primary: 'build-muscle', secondary: 'none' };
const BOTH: Goals = { primary: 'build-muscle', secondary: 'strength' };
const STRENGTH: Goals = { primary: 'strength', secondary: 'build-muscle' };
const ARMS: Goals = { primary: 'bigger-arms', secondary: 'none' };
const MUSCLE_ARMS: Goals = { primary: 'build-muscle', secondary: 'bigger-arms' };
type Minutes = UserProfile['schedule']['typicalDurationMinutes'];
const plainOn = (goals: Goals, days: Weekday[], minutes: Minutes): UserProfile => {
  const own = onDays({ ...lifter(), goals }, days);
  return { ...own, schedule: { ...own.schedule, typicalDurationMinutes: minutes } };
};

/** Four weeks on the goals alone, `off` weeks away, then `weeks` with the physique. */
function shapedWeeks(shaped: UserProfile, weeks: number, off = 0) {
  const start = plannedWeeks(withoutPhysique(shaped), 4);
  const after = plannedWeeks(shaped, weeks, start.history, 4 + off);
  return { before: start.days, days: after.days };
}
const dayOf = (day: PlannedDay) => day.week * 7 + day.day;
const inSlot = (workout: GeneratedWorkout, slot: number) =>
  allEntries(workout.blocks).find((entry) => entry.slot === slot);

/** The lifts of the goals' own plan a day has not, with none in for them: no pick, and no place given. */
function goneForNothing({ workout }: PlannedDay): string[] {
  const pattern = (id: string) => requireExercise(id).movementPattern;
  const lifts = Object.entries(workout.physiqueShift?.lifts ?? {});
  const came = lifts.filter(([id, { sets }]) => sets < 0 && workingSetsOf(workout, id) === -sets);
  const instead = [...came.map(([id]) => id), ...(workout.places ?? []).map(({ from }) => from)];
  return lifts
    .filter(([id, { sets }]) => sets > 0 && workingSetsOf(workout, id) === 0)
    .map(([id]) => id)
    .filter((id) => !instead.map(pattern).includes(pattern(id)));
}

const LIFTERS: [name: string, shaped: UserProfile, off: number, weeks?: number][] = [
  ['V-taper, four days', withPhysiqueGoal(plainOn(BOTH, FOUR, 60), 'v-taper'), 0],
  [
    'V-taper, Bigger arms a goal too',
    withPhysiqueGoal(plainOn(MUSCLE_ARMS, FOUR, 60), 'v-taper'),
    0,
  ],
  ['V-taper after three weeks off', withPhysiqueGoal(plainOn(BOTH, FOUR, 60), 'v-taper'), 3],
  [
    'V-taper, three days of an hour and a half',
    withPhysiqueGoal(plainOn(BOTH, THREE, 90), 'v-taper'),
    0,
    3,
  ],
  // The triceps have most of their work from presses here, and few lifts of their own.
  [
    'side delts, calves and upper chest',
    withPhysiqueGoal(plainOn(BOTH, FOUR, 60), 'custom', ['side-delts', 'calves', 'upper-chest']),
    0,
  ],
  // Days next to each other: a muscle is often still recovering, or would be by the next one.
  ['V-taper, Monday to Friday', withPhysiqueGoal(plainOn(BOTH, WORK_WEEK, 45), 'v-taper'), 0, 2],
  ['V-taper, six days', withPhysiqueGoal(plainOn(STRENGTH, SIX, 60), 'v-taper'), 0, 2],
  ['V-taper, five full hours', withPhysiqueGoal(plainOn(MUSCLE, WORK_WEEK, 60), 'v-taper'), 0, 2],
  // A hammer curl comes in for one curl of a day that has two.
  [
    'side delts, calves and forearms, five long days',
    withPhysiqueGoal(plainOn(STRENGTH, FIVE, 75), 'custom', ['side-delts', 'calves', 'forearms']),
    0,
    2,
  ],
  [
    'Bigger upper body, five short days',
    withPhysiqueGoal(plainOn(STRENGTH, FIVE, 45), 'upper-body'),
    0,
  ],
  [
    'obliques, traps and forearms, five days',
    withPhysiqueGoal(plainOn(BOTH, FIVE, 45), 'custom', ['obliques', 'traps', 'forearms']),
    0,
  ],
  [
    'obliques, traps and forearms, Strength first',
    withPhysiqueGoal(plainOn(STRENGTH, FIVE, 45), 'custom', ['obliques', 'traps', 'forearms']),
    0,
  ],
];

for (const [name, shaped, off, weeks = 5] of LIFTERS) {
  describe(`${name}: what the physique changed of each day`, () => {
    const { before, days } = shapedWeeks(shaped, weeks, off);
    const lifts = (day: PlannedDay) => day.workout.physiqueShift?.lifts ?? {};

    it('kept every lift of the day once it was begun', () => {
      // Its first lift done, and the rest planned again forty minutes on, as after a pause.
      const slotsOf = (workout: GeneratedWorkout) =>
        new Map(allEntries(workout.blocks).map((entry) => [entry.slot, entry.exerciseId]));
      for (const day of days) {
        const was = slotsOf(day.workout);
        const again = generateWorkout({
          profile: shaped,
          location: GYM,
          history: day.before,
          now: new Date(Date.parse(day.now) + 40 * 60_000).toISOString(),
          day: day.now,
          duration: 'default',
          constraints: {
            ...day.constraints,
            templateId: day.workout.templateId,
            keep: [{ entry: allEntries(day.workout.blocks)[0]!, frozen: true }],
            keepBlocks: day.workout.blocks,
            begun: true,
            ...(day.workout.places ? { places: day.workout.places } : {}),
          },
        });
        for (const [slot, id] of slotsOf(again)) expect(id, day.now).toBe(was.get(slot) ?? id);
        expect(again.places, day.now).toEqual(day.workout.places);
      }
    });

    it('took a lift’s place or a set only from muscles that keep their own week, whichever', () => {
      // The owner, 2026-12-24: "Physique emphasis should never result in neglecting other muscles."
      // Read here from the days themselves: the seven up to each one, as they were trained. What the
      // weeks come to beside the same lifter's without the physique is in physiqueDelivery.test.ts.
      const targets = weeklyTargets(shaped);
      const trained = [...before, ...days];
      let gave = 0;
      for (const day of days) {
        const moved = allEntries(day.workout.blocks).filter((entry) => entry.gave !== undefined);
        const givers = [
          ...(day.workout.places ?? []).map((place) => place.from),
          ...moved.map((entry) => entry.exerciseId),
        ];
        for (const giver of givers) {
          const { primaryMuscles, secondaryMuscles } = requireExercise(giver);
          for (const muscle of [...primaryMuscles, ...secondaryMuscles]) {
            gave += 1;
            const label = `${muscle} for ${giver}, week ${day.week} day ${day.day}`;
            const week = trained
              .filter((one) => dayOf(one) > dayOf(day) - 7 && dayOf(one) <= dayOf(day))
              .reduce((sum, one) => sum + setsFor(one.workout, muscle), 0);
            expect(week, label).toBeGreaterThanOrEqual(targets[muscle]);
            expect(keepsWork(muscle), label).toBe(false);
          }
        }
      }
      expect(gave).toBeGreaterThan(0);
    });

    it('left each muscle whose lift it took an isolation lift of its own in the week', () => {
      // Arms grow from presses and pulls, and more from lifts of their own too (31268995, 32149887).
      const trained = [...before, ...days];
      for (const day of days) {
        const lifted = trained
          .filter((one) => dayOf(one) > dayOf(day) - 7 && dayOf(one) <= dayOf(day))
          .flatMap((one) => allEntries(one.workout.blocks))
          .map(({ exerciseId }) => requireExercise(exerciseId))
          .filter(({ compound }) => !compound);
        for (const { from } of day.workout.places ?? []) {
          for (const muscle of requireExercise(from).primaryMuscles) {
            const its = lifted.filter((one) => one.primaryMuscles.includes(muscle));
            expect(its.length, `${muscle} for ${from}, ${day.now}`).toBeGreaterThan(0);
          }
        }
      }
    });

    it('gave each place the sets it names: the lift that came in, or the day’s own over its own', () => {
      for (const day of days) {
        for (const place of day.workout.places ?? []) {
          const entries = allEntries(day.workout.blocks);
          const label = `${place.from} for ${place.for}, week ${day.week} day ${day.day}`;
          const took = entries.find((entry) => entry.slot === (place.to ?? place.slot))!;
          const sets = took.sets.filter((set) => set.kind === 'working').length;
          expect(requireExercise(took.exerciseId).primaryMuscles, label).toContain(place.for);
          if (place.to === undefined) {
            // With those of a place whose sets it took after, if any.
            const more = (day.workout.places ?? [])
              .filter((other) => other.to === place.slot)
              .reduce((sum, other) => sum + other.sets, 0);
            expect(sets - (took.carried ?? 0), label).toBe(place.sets + more);
          } else {
            // Over the two a lift is never cut below, and to five at most.
            const more = (day.workout.places ?? [])
              .filter((other) => other.to === place.to)
              .reduce((sum, other) => sum + other.sets, 0);
            expect(sets, label).toBeGreaterThanOrEqual(2 + more);
            expect(sets, label).toBeLessThanOrEqual(5);
            expect(
              entries.some((entry) => entry.slot === place.slot),
              label,
            ).toBe(false);
          }
        }
      }
    });

    it('gave no place to a muscle still recovering, and worked none too soon for one', () => {
      for (const day of days) {
        const { held } = carryGate({
          history: day.before,
          now: day.now,
          readiness: null,
          resets: null,
          closed: false,
        });
        const label = `week ${day.week} day ${day.day}`;
        for (const place of day.workout.places ?? []) {
          expect(held(place.for), `${label}: ${place.for}`).toBe(false);
        }
        if (day.tooSoon.length === 0) continue;
        // What the day works too soon, the goals' own plan of it does too.
        const goals = generateWorkout({
          profile: withoutPhysique(shaped),
          location: GYM,
          history: day.before.map(asTheGoalsHadIt),
          now: day.now,
          duration: 'default',
          constraints: day.constraints,
        });
        const soon = tooSoonToday(goals, recoveryWindows(day.before, { now: day.now }), day.now);
        expect(
          soon.map((item) => item.muscle),
          label,
        ).toEqual(expect.arrayContaining(day.tooSoon));
      }
    });

    it('planned a drop set only for a muscle the goals’ own plan reads as under half its week', () => {
      const own = withoutPhysique(shaped);
      for (const day of days) {
        const history = day.before.map(asTheGoalsHadIt);
        const week = computeMusclePriorities(
          own,
          computeWeeklyVolume(history, day.now),
          computeExposure(history, day.now, day.now),
        );
        for (const entry of allEntries(day.workout.blocks).filter((one) => one.dropSet)) {
          const under = week.filter(
            ({ muscle, weeklySetsDone, weeklyTarget }) =>
              entry.chosenFor.includes(muscle) && weeklySetsDone / weeklyTarget < 0.5,
          );
          const label = `${entry.exerciseId}, week ${day.week} day ${day.day}`;
          expect(under.length, label).toBeGreaterThan(0);
        }
      }
    });

    it('gave each slot the goals’ own lift, or one that gives its muscles more', () => {
      const emphasis = physiqueEmphasis(shaped);
      const fit = (id: string) => physiqueFit(requireExercise(id), emphasis);
      for (const day of days) {
        const goals = generateWorkout({
          profile: withoutPhysique(shaped),
          location: GYM,
          history: day.before.map(asTheGoalsHadIt),
          now: day.now,
          duration: 'default',
          constraints: day.constraints,
        });
        const placed = (day.workout.places ?? []).map((place) => place.slot);
        const entries = allEntries(day.workout.blocks);
        for (const { slot, exerciseId } of entries) {
          const theirs = inSlot(goals, slot!)?.exerciseId;
          if (placed.includes(slot!) || !theirs) continue;
          // Still in the day: here, or in the place of another.
          if (entries.some((entry) => entry.exerciseId === theirs)) continue;
          const label = `week ${day.week} day ${day.day}: ${theirs} > ${exerciseId}`;
          expect(fit(exerciseId), label).toBeGreaterThan(fit(theirs));
        }
      }
    });

    it('swapped no lift but for one that gives its muscles more, and none new for one done', () => {
      const emphasis = physiqueEmphasis(shaped);
      for (const day of days) {
        const places = day.workout.places ?? [];
        const own = allEntries(day.workout.blocks).map((entry) => entry.exerciseId);
        const placed = places.map(
          (place) =>
            allEntries(day.workout.blocks).find((entry) => entry.slot === (place.to ?? place.slot))
              ?.exerciseId,
        );
        const shift = Object.entries(lifts(day));
        const out = shift
          .filter(([id, lift]) => lift.sets > 0 && !own.includes(id))
          .map(([id]) => id)
          .filter((id) => !places.some((place) => place.from === id));
        const came = shift
          .filter(([id, lift]) => lift.sets < 0 && workingSetsOf(day.workout, id) === -lift.sets)
          .map(([id]) => id)
          .filter((id) => !placed.includes(id));
        const label = `week ${day.week} day ${day.day}: ${out.join(', ')} > ${came.join(', ')}`;
        const done = (id: string) =>
          day.before.some((workout) => workout.entries.some((entry) => entry.exerciseId === id));
        for (const id of came) {
          const pattern = requireExercise(id).movementPattern;
          const was = out.find((other) => requireExercise(other).movementPattern === pattern);
          // One with no lift out of the plan for it is one the goals' plan left out for time.
          if (!was) continue;
          expect(physiqueFit(requireExercise(id), emphasis), label).toBeGreaterThan(
            physiqueFit(requireExercise(was), emphasis),
          );
          expect(done(was) && !done(id), label).toBe(false);
        }
        expect(goneForNothing(day), label).toEqual([]);
      }
    });
  });
}

describe('a day the physique may not change', () => {
  describe('in half an hour, with a lift picked for the forearms', () => {
    const setsOf = (workout: GeneratedWorkout) =>
      allEntries(workout.blocks).map((one) => [
        one.exerciseId,
        workingSetsOf(workout, one.exerciseId),
      ]);
    /** A day of a four-day lifter's week cut to half an hour: as planned, and once it is begun. */
    const halfHour = (goals: Goals, at: number) => {
      const plain = plainOn(goals, FOUR, 45);
      const day = shapedWeeks(plain, 1).days[at]!;
      const plan = (profile: UserProfile, minutes = 0, more: GenerationConstraints = {}) =>
        generateWorkout({
          profile,
          location: GYM,
          history: day.before,
          now: new Date(Date.parse(day.now) + minutes * 60_000).toISOString(),
          day: day.now,
          duration: 30,
          constraints: { ...day.constraints, ...more },
        });
      const begun = (profile: UserProfile) => {
        const { templateId, blocks } = plan(profile);
        const keep = [{ entry: allEntries(blocks)[0]!, frozen: true }];
        return plan(profile, 40, { templateId, keep, keepBlocks: blocks, begun: true });
      };
      return { plain, shaped: withPhysiqueGoal(plain, 'custom', ['forearms']), plan, begun };
    };

    it('stays the goals’ own where the hammer curl would put the rear delts’ lift out', () => {
      // The goals' plan leaves its own curl out for time, so the slot read as unchanged (the review).
      const { plain, shaped, plan, begun } = halfHour(ARMS, 2);
      expect(setsOf(plan(plain))).toContainEqual(['rear-delt-fly', 2]);
      expect(setsOf(plan(shaped))).toEqual(setsOf(plan(plain)));
      expect(plan(shaped).physiqueShift).toBeUndefined();
      // Nor does it come in once the day is begun.
      expect(setsOf(begun(shaped))).toEqual(setsOf(begun(plain)));
    });

    it('... and where it would itself be left out, and the biceps go without a curl', () => {
      const { plain, shaped, plan } = halfHour(STRENGTH, 2);
      expect(setsOf(plan(plain))).toContainEqual(['ez-bar-curl', 2]);
      expect(setsOf(plan(shaped))).toEqual(setsOf(plan(plain)));
    });
  });

  it('leaves the curl in where the hammer curl picked for the forearms has no room', () => {
    // Half an hour: the hammer curl takes longer, was left out for it, and the bench press had the
    // curl's minutes. The biceps had their week without it; the forearms had nothing for it either.
    const shaped = withPhysiqueGoal(plainOn(STRENGTH, SIX, 30), 'custom', ['forearms']);
    const { days } = shapedWeeks(shaped, 3);
    expect(allEntries(days[0]!.workout.blocks).map((one) => one.exerciseId)).toContain(
      'ez-bar-curl',
    );
    expect(days.flatMap(goneForNothing)).toEqual([]);
  });

  it('... and in it comes in half an hour too, where nobody goes short for it', () => {
    // The pushdown gives the obliques its place: the goals' plan has it, theirs had none.
    const muscles: MuscleId[] = ['forearms', 'traps', 'obliques'];
    const shaped = withPhysiqueGoal(plainOn(MUSCLE, FOUR, 60), 'custom', muscles);
    const day = shapedWeeks(shaped, 2).days[4]!;
    const half = generateWorkout({
      profile: shaped,
      location: GYM,
      history: day.before,
      now: day.now,
      duration: 30,
      constraints: day.constraints,
    });
    expect(allEntries(half.blocks).map((one) => one.exerciseId)).toContain('pallof-press');
    expect(Object.keys(half.physiqueShift!.lifts)).toContain('cable-triceps-pushdown');
  });

  it('takes of a muscle the goals name only what it has past the target they raise for it', () => {
    // Bigger arms asks sixteen sets a week of them and the V-taper one more, where ten would do: the
    // triceps had twenty, and give the side delts some, down to seventeen and no lower.
    const shaped = withPhysiqueGoal(plainOn(ARMS, FOUR, 60), 'v-taper');
    const { triceps } = weeklyTargets(shaped);
    expect(triceps).toBe(17);
    const { before, days } = shapedWeeks(shaped, 2);
    const from = days.flatMap((day) => (day.workout.places ?? []).map((place) => place.from));
    expect(from.flatMap((id) => requireExercise(id).primaryMuscles)).toContain('triceps');
    const trained = [...before, ...days];
    for (const day of days) {
      if (!day.workout.places?.length) continue;
      const week = trained
        .filter((one) => dayOf(one) > dayOf(day) - 7 && dayOf(one) <= dayOf(day))
        .reduce((sum, one) => sum + setsFor(one.workout, 'triceps'), 0);
      expect(week, day.now).toBeGreaterThanOrEqual(triceps);
    }
  });
});

describe('a place given in a day’s plan', () => {
  const taper = withPhysiqueGoal(plainOn(MUSCLE, FOUR, 60), 'v-taper');
  const { days } = shapedWeeks(taper, 3);
  // The first day and no lift, where the plan has none: each test then says so itself.
  const day =
    days.find((one) =>
      one.workout.places?.some((place) => place.to === undefined && place.for === 'side-delts'),
    ) ?? days[0]!;
  const place: PlaceGiven = day.workout.places?.find((one) => one.for === 'side-delts') ?? {
    slot: 0,
    from: 'none',
    for: 'side-delts',
    sets: 0,
  };
  const plan = (constraints: Partial<GenerationConstraints> = {}, profile = taper) =>
    generateWorkout({
      profile,
      location: GYM,
      history: day.before,
      now: day.now,
      duration: 'default',
      // What the plan keeps here stands for a workout begun.
      constraints: { ...day.constraints, begun: constraints.keep !== undefined, ...constraints },
    });
  const lifts = (workout: GeneratedWorkout) =>
    allEntries(workout.blocks).map((entry) => entry.exerciseId);

  it('brings a lift for the muscle into the slot, and says so', () => {
    const came = inSlot(day.workout, place.slot)!;
    expect(requireExercise(came.exerciseId).primaryMuscles).toContain('side-delts');
    expect(came.sets.filter((set) => set.kind === 'working')).toHaveLength(place.sets);
    expect(lifts(day.workout)).not.toContain(place.from);
    expect(lifts(plan({}, withoutPhysique(taper)))).toContain(place.from);
    const line = `${requireExercise(came.exerciseId).name} in place of ${requireExercise(place.from).name}: your physique goal asks the week for more side delts`;
    expect(day.workout.explanation.fittingSteps.some((step) => step.startsWith(line))).toBe(true);
  });

  it('is kept with the plan as stored, and dropped alone where it cannot be read', () => {
    const stored = GeneratedWorkoutSchema.parse(JSON.parse(JSON.stringify(day.workout)));
    expect(stored.places).toEqual(day.workout.places);
    expect(stored.physiqueShift).toEqual(day.workout.physiqueShift);
    for (const broken of [
      { places: 'none' },
      { places: [{ ...place, slot: -1 }] },
      { places: [{ ...place, for: 'wings' }] },
      { places: [{ ...place, sets: 0 }] },
    ]) {
      const parsed = GeneratedWorkoutSchema.parse({ ...day.workout, ...broken });
      expect(parsed.places, JSON.stringify(broken)).toBeUndefined();
      expect(parsed.blocks).toHaveLength(day.workout.blocks.length);
    }
    const odd = GeneratedWorkoutSchema.parse({ ...day.workout, physiqueShift: { lifts: [1] } });
    expect(odd.physiqueShift).toBeUndefined();
    const older = JSON.parse(JSON.stringify({ ...day.workout, places: undefined }));
    expect(GeneratedWorkoutSchema.parse(older).places).toBeUndefined();
  });

  it('is laid out again in a day under way, and is the slot’s own lift’s without it', () => {
    const first = allEntries(day.workout.blocks)[0]!;
    const again = plan({ keep: [{ entry: first, frozen: false }], places: day.workout.places });
    expect(lifts(again)).toEqual(lifts(day.workout));
    expect(again.places).toEqual(day.workout.places);
    // Under way, no new place is given: with none asked for, the slot has its own lift.
    const without = plan({ keep: [{ entry: first, frozen: false }] });
    expect(without.places).toBeUndefined();
    expect(lifts(without)).toContain(place.from);
  });

  it('is not given again on a profile that asks for none, or for another muscle', () => {
    const balanced = withoutPhysique(taper);
    const same = plan({}, balanced);
    expect(plan({ places: day.workout.places }, balanced).blocks).toEqual(same.blocks);
    const legs = withPhysiqueGoal(balanced, 'lower-body');
    expect(
      plan({ places: day.workout.places }, legs).places?.some((one) => one.for === 'side-delts') ??
        false,
    ).toBe(false);
    // Nor in a day under way, once the lifter picks another physique.
    const keep = [{ entry: allEntries(day.workout.blocks)[0]!, frozen: false }];
    const under = plan({ keep, places: day.workout.places }, legs);
    expect(under.places).toBeUndefined();
    expect(lifts(under)).toContain(place.from);
  });

  it('gives the slot back to its own lift where the lift that takes its sets is not there', () => {
    const first = allEntries(day.workout.blocks)[0]!;
    const nowhere = { ...place, to: 99 };
    const again = plan({ keep: [{ entry: first, frozen: false }], places: [nowhere] });
    expect(lifts(again)).toContain(place.from);
    expect(again.places).toBeUndefined();
    // In its own place among the lifts, not at the end of the day.
    const slots = allEntries(again.blocks).map((entry) => entry.slot!);
    const own = allEntries(plan({ keep: [{ entry: first, frozen: false }] }).blocks).map(
      (entry) => entry.slot!,
    );
    expect(slots).toEqual(own);
  });

  it('is of a lift for the muscle, where its movement has others', () => {
    // Of the curls the one for the forearms, new to the lifter as it is.
    const profile: UserProfile = {
      ...withPhysiqueGoal(withoutPhysique(taper), 'custom', ['forearms']),
      exercisePreferences: { preferred: [], disliked: [requireExercise('hammer-curl').name] },
    };
    const again = plan(
      {
        keep: [{ entry: allEntries(day.workout.blocks)[0]!, frozen: false }],
        places: [{ ...place, for: 'forearms' }],
      },
      profile,
    );
    expect(again.places?.map((one) => one.for)).toEqual(['forearms']);
    const came = requireExercise(inSlot(again, place.slot)!.exerciseId);
    expect(came.movementPattern).toBe('elbow-flexion');
    expect(came.primaryMuscles).toContain('forearms');
  });

  it('is not kept where no lift for the muscle fits: the slot has its own lift again', () => {
    const keep = [{ entry: allEntries(day.workout.blocks)[0]!, frozen: false }];
    const raises = allExercises().filter(({ primaryMuscles }) =>
      primaryMuscles.includes('side-delts'),
    );
    const none: UserProfile = {
      ...taper,
      exercisePreferences: { preferred: [], disliked: raises.map((exercise) => exercise.name) },
    };
    const again = plan({ keep, places: [place] }, none);
    expect(lifts(again)).toContain(place.from);
    expect(again.places).toBeUndefined();
  });

  it('is none past the slots the day has: a plan laid out by an older copy of the split', () => {
    const keep = [{ entry: allEntries(day.workout.blocks)[0]!, frozen: false }];
    // An hour and a half: the day has the minutes for a set more.
    const long = (places: PlaceGiven[]) =>
      generateWorkout({
        profile: withPhysiqueGoal(plainOn(MUSCLE, FOUR, 90), 'v-taper'),
        location: GYM,
        history: day.before,
        now: day.now,
        duration: 'default',
        constraints: { ...day.constraints, begun: true, keep, places },
      });
    const without = long([]);
    const emphasis = physiqueEmphasis(taper);
    const named = ({ exerciseId }: { exerciseId: string }) =>
      requireExercise(exerciseId).primaryMuscles.find((muscle) => (emphasis[muscle] ?? 0) > 0);
    const [lift] = allEntries(without.blocks).slice(1).filter(named);
    // Its sets for a slot the day has not either, or for a lift of the day's: that has none more by it.
    for (const [to, muscle] of [[41, place.for] as const, [lift!.slot!, named(lift!)!] as const]) {
      const again = long([{ ...place, slot: 40, to, for: muscle }]);
      expect(again.places, muscle).toBeUndefined();
      expect(again.blocks, muscle).toEqual(without.blocks);
    }
  });

  it('is none on a catch-up, whatever it is asked, begun or not', () => {
    const muscles = (['side-delts', 'rear-delts', 'calves'] as const).map((muscle) => ({
      muscle,
      sets: 3,
      minRir: 1,
      why: 'behind' as const,
    }));
    const catchUp: CatchUpSpec = { kind: 'catch-up', muscles, sitOut: [] };
    expect(plan({ catchUp, places: day.workout.places }).places).toBeUndefined();
    const own = plan({ catchUp });
    const last = allEntries(own.blocks).at(-1)!;
    const begun = plan({
      catchUp,
      keep: [{ entry: last, frozen: false }],
      places: [{ ...place, slot: 0, for: 'lats' }],
    });
    expect(begun.places).toBeUndefined();
    expect(lifts(begun)).toEqual(lifts(own));
    // Nor is a lift picked for it, begun or not: the goals' own curl, none for the forearms.
    const curls = generateWorkout({
      profile: withPhysiqueGoal(withoutPhysique(taper), 'custom', ['forearms']),
      location: GYM,
      history: day.before,
      now: day.now,
      duration: 'default',
      constraints: {
        catchUp: { ...catchUp, muscles: [{ muscle: 'biceps', sets: 3, minRir: 1, why: 'behind' }] },
      },
    });
    expect(lifts(curls)).toEqual(['ez-bar-curl']);
    expect(curls.physiqueShift).toBeUndefined();
  });

  it('and nothing else of a catch-up changes for a physique, at any length', () => {
    // Ranked by the physique, a quarter of an hour kept the calves' lift and left the biceps' out.
    const lower = withPhysiqueGoal(plainOn(MUSCLE, FOUR, 60), 'lower-body');
    const cases: [UserProfile, PlannedDay, MuscleId[]][] = [
      [taper, day, ['chest', 'side-delts', 'upper-back', 'biceps', 'triceps', 'quads']],
      [lower, shapedWeeks(lower, 1).days[0]!, ['calves', 'quads', 'biceps', 'triceps']],
    ];
    for (const [shaped, on, muscles] of cases) {
      const given = muscles.map((muscle) => ({
        muscle,
        sets: 4,
        minRir: 1,
        why: 'behind' as const,
      }));
      for (const duration of [15, 30, 45] as const) {
        const planFor = (profile: UserProfile) => {
          const { blocks } = generateWorkout({
            profile,
            location: GYM,
            history: on.before,
            now: on.now,
            duration,
            constraints: { catchUp: { kind: 'catch-up', muscles: given, sitOut: [] } },
          });
          return allEntries(blocks).map((one) => [one.exerciseId, one.sets.length]);
        };
        const label = `${shaped.physique!.goal}, ${duration} minutes`;
        expect(planFor(shaped), label).toEqual(planFor(withoutPhysique(shaped)));
      }
    }
  });

  it('is given as on any day where a catch-up has no lift left: the day is the split’s own again', () => {
    const muscles = [{ muscle: 'side-delts' as const, sets: 3, minRir: 1, why: 'behind' as const }];
    const emptied = plan({ catchUp: { kind: 'catch-up', muscles, sitOut: ['side-delts'] } });
    expect(emptied.templateId).toBe(day.workout.templateId);
    expect(lifts(emptied)).toEqual(lifts(day.workout));
    expect(emptied.places).toEqual(day.workout.places);
    expect(emptied.physiqueShift).toEqual(day.workout.physiqueShift);
  });

  it('is never of a lift the lifter chose: a favourite, or the one kept in another’s place', () => {
    const favourite: UserProfile = {
      ...taper,
      exercisePreferences: { ...taper.exercisePreferences, preferred: [place.from] },
    };
    expect(lifts(plan({}, favourite))).toContain(place.from);
    const swap: LastingSwap = {
      from: place.from,
      to: 'skull-crusher',
      setAt: day.now,
      until: addLocalDays(day.now, 28),
    };
    expect(place.from).not.toBe(swap.to);
    expect(lifts(plan({ swaps: [swap] }))).toContain(swap.to);
  });

  it('is never of a lift for the coach focus', () => {
    const [focusMuscle] = requireExercise(place.from).primaryMuscles;
    expect(focusMuscle).toBe('triceps');
    const focused = plan({ focusMuscle });
    expect(lifts(focused)).toContain(place.from);
    expect(focused.places?.some((one) => one.from === place.from) ?? false).toBe(false);
  });

  it('is not for a muscle still inside its recovery window', () => {
    const at = addLocalDays(day.now, -1);
    const last = day.before.at(-1)!;
    const raise: WorkoutRecord = {
      ...last,
      id: 'raises',
      startedAt: at,
      completedAt: at,
      entries: [
        {
          exerciseId: 'lateral-raise',
          sets: Array.from({ length: 5 }, () => ({
            kind: 'working' as const,
            reps: 12,
            weight: 20,
            rir: 0,
            completed: true,
          })),
        },
      ],
    };
    const held = generateWorkout({
      profile: taper,
      location: GYM,
      history: [...day.before, raise],
      now: day.now,
      duration: 'default',
      constraints: { ...day.constraints, templateId: day.workout.templateId },
    });
    expect(held.templateId).toBe(day.workout.templateId);
    expect(held.places?.some((one) => one.for === 'side-delts') ?? false).toBe(false);
  });

  it('keeps those the plan has on a day that asks for less, and gives no other', () => {
    const two = days.find((one) => (one.workout.places?.length ?? 0) === 2)!;
    const [first] = two.workout.places!;
    const less = (places: PlaceGiven[]) =>
      generateWorkout({
        profile: taper,
        location: GYM,
        history: two.before,
        now: two.now,
        duration: 'default',
        constraints: {
          ...two.constraints,
          adjust: { sets: -1, rir: 1, restFactor: 1, loadScale: 1 } as PrescriptionAdjustment,
          places,
        },
      }).places;
    expect(less([first!])?.map((one) => one.slot)).toEqual([first!.slot]);
    expect(less([])).toBeUndefined();
  });

  describe('through a change of the day', () => {
    const change = (
      trigger: RecalibrationTrigger,
      on: PlannedDay = day,
      completed: CompletedWork = emptyCompleted(),
      profile: UserProfile = taper,
    ) => {
      const result = recalibrate({
        trigger,
        workout: on.workout,
        completed,
        lockedEntryIds: [],
        currentEntryId: null,
        duration: 'default',
        profile,
        location: GYM,
        loading: { missingPlates: [] },
        history: on.before,
        constraints: {
          ...emptyConstraints(),
          ...on.constraints,
        },
        reason: 'physique places',
        timestamp: on.now,
      });
      if (!result.ok) throw new Error(result.error);
      return result.workout;
    };
    const came = inSlot(day.workout, place.slot)!;

    it('stays through “Make it easier”, with its line', () => {
      const easier = change({ type: 'intensity', direction: 'easier' });
      expect(inSlot(easier, place.slot)?.exerciseId).toBe(came.exerciseId);
      expect(easier.places?.some((one) => one.slot === place.slot)).toBe(true);
      expect(easier.explanation.fittingSteps.filter(isPhysiqueMoveLine).length).toBeGreaterThan(0);
    });

    it('gives a lift back to a workout begun and made easier, where a muscle would go short', () => {
      const [first] = allEntries(day.workout.blocks);
      const set = first!.sets.find((one) => one.kind === 'working')!;
      const begun: CompletedWork = {
        ...emptyCompleted(),
        startedAt: day.now,
        elapsedSeconds: 300,
        sets: [
          {
            entryId: first!.id,
            exerciseId: first!.exerciseId,
            setIndex: set.index,
            kind: 'working',
            reps: set.targetReps[0],
            weight: set.targetWeight,
            rir: set.targetRir,
            completedAt: day.now,
          },
        ],
      };
      // A set off every lift leaves the biceps short of their week without the curl: the lats' two sets
      // go back to it, the side delts' stay, and the days after read the plan as it now is.
      expect(day.workout.places).toHaveLength(2);
      const after = change({ type: 'intensity', direction: 'easier' }, day, begun);
      expect(after.places).toEqual([place]);
      const other = day.workout.places!.find((one) => one.slot !== place.slot)!;
      expect(inSlot(after, other.slot)?.exerciseId).toBe(other.from);
      expect(Object.keys(after.physiqueShift!.lifts).sort()).toEqual(
        [place.from, came.exerciseId].sort(),
      );
    });

    it('never takes a lift past five sets, on a day made harder too', () => {
      const strong = withPhysiqueGoal(plainOn(BOTH, FOUR, 60), 'v-taper');
      const given = shapedWeeks(strong, 2).days.find((one) =>
        one.workout.places?.some(
          (its) =>
            its.to !== undefined &&
            workingSetsOf(one.workout, inSlot(one.workout, its.to)!.exerciseId) === 5,
        ),
      );
      expect(given, 'a day with a lift a place took to five sets').toBeDefined();
      const harder = change(
        { type: 'intensity', direction: 'harder' },
        given!,
        emptyCompleted(),
        strong,
      );
      expect(harder.places?.length).toBeGreaterThan(0);
      for (const id of lifts(harder)) expect(workingSetsOf(harder, id), id).toBeLessThanOrEqual(5);
      // Its own four that day and the two it was given would be six.
      const place = given!.workout.places!.find((its) => its.to !== undefined)!;
      const built = generateWorkout({
        profile: strong,
        location: GYM,
        history: given!.before,
        now: given!.now,
        duration: 'default',
        constraints: {
          ...given!.constraints,
          keep: [{ entry: allEntries(given!.workout.blocks)[0]!, frozen: false }],
          keepBlocks: given!.workout.blocks,
          begun: true,
          places: [place],
          adjust: { sets: 1, rir: 0, restFactor: 1, loadScale: 1 } as PrescriptionAdjustment,
        },
      });
      expect(built.places).toEqual([place]);
      const took = inSlot(built, place.to!)!;
      expect(took.sets.filter((set) => set.kind === 'working')).toHaveLength(5);
    });

    it('is asked again after a swap, until the workout is begun: a shorter day takes it back', () => {
      // A swap keeps its lift through every rebuild. With the day kept as laid out for it, half an
      // hour planned no curl at all: the lats' lift stood in the curl's place, and the biceps' week
      // came to nine and a half sets of ten.
      const upper = withPhysiqueGoal(plainOn(BOTH, FOUR, 60), 'upper-body');
      const on = shapedWeeks(upper, 2).days.find((one) =>
        one.workout.places?.some(
          ({ from }) => requireExercise(from).primaryMuscles[0] === 'biceps',
        ),
      );
      expect(on, 'a day with a curl’s place given').toBeDefined();
      const pushdown = allEntries(on!.workout.blocks).find((one) =>
        requireExercise(one.exerciseId).primaryMuscles.includes('triceps'),
      )!;
      const ask: Omit<RecalibrationRequest, 'trigger' | 'workout' | 'constraints'> = {
        completed: emptyCompleted(),
        lockedEntryIds: [],
        currentEntryId: null,
        duration: 'default',
        profile: upper,
        location: GYM,
        loading: { missingPlates: [] },
        history: on!.before,
        reason: 'a swap, then half an hour',
        timestamp: on!.now,
      };
      const swapped = recalibrate({
        ...ask,
        trigger: { type: 'replace', entryId: pushdown.id, exerciseId: 'skull-crusher' },
        workout: on!.workout,
        constraints: { ...emptyConstraints(), ...on!.constraints },
      });
      if (!swapped.ok) throw new Error(swapped.error);
      expect(swapped.workout.places).toEqual(on!.workout.places);
      const short = recalibrate({
        ...ask,
        trigger: { type: 'duration', choice: 30 },
        workout: swapped.workout,
        constraints: swapped.constraints,
      });
      if (!short.ok) throw new Error(short.error);
      expect(lifts(short.workout)).toContain('skull-crusher');
      const targets = weeklyTargets(upper);
      const week = computeWeeklyVolume(on!.before, addLocalDays(on!.now, 1)).biceps;
      const sets = week.direct + week.indirect + setsFor(short.workout, 'biceps');
      expect(sets).toBeGreaterThanOrEqual(targets.biceps);
    });

    describe('with a lift the lifter keeps, or the workout begun', () => {
      const took = days.find((one) => one.workout.places?.some(({ to }) => to !== undefined));
      const run = (on: PlannedDay, more: Partial<RecalibrationRequest>) => {
        const result = recalibrate({
          trigger: { type: 'duration', choice: 'default' },
          workout: on.workout,
          completed: emptyCompleted(),
          lockedEntryIds: [],
          currentEntryId: null,
          duration: 'default',
          profile: taper,
          location: GYM,
          loading: { missingPlates: [] },
          history: on.before,
          constraints: { ...emptyConstraints(), ...on.constraints },
          reason: 'a lift the lifter keeps',
          timestamp: on.now,
          ...more,
        });
        if (!result.ok) throw new Error(result.error);
        return result;
      };
      const begun: CompletedWork = {
        ...emptyCompleted(),
        startedAt: day.now,
        elapsedSeconds: 60,
      };
      const setsOf = (workout: GeneratedWorkout) =>
        Object.fromEntries(lifts(workout).map((id) => [id, workingSetsOf(workout, id)]));

      it('stays as it was with its own lift pinned, and what it changed of the plan with it', () => {
        // The one whose lift came in, and the one whose sets the day's own lift took.
        for (const [on, given] of [
          [day, place],
          [took!, took!.workout.places!.find(({ to }) => to !== undefined)!],
        ] as const) {
          const lift = inSlot(on.workout, given.to ?? given.slot)!;
          const pinned = run(on, { trigger: { type: 'pin', entryId: lift.id, pinned: true } });
          const same = run(on, {
            workout: pinned.workout,
            constraints: pinned.constraints,
          }).workout;
          expect(inSlot(same, given.to ?? given.slot)?.exerciseId).toBe(lift.exerciseId);
          expect(lifts(same)).not.toContain(given.from);
          expect(same.places).toContainEqual(given);
          const changed = on.workout.physiqueShift!.lifts;
          expect(changed[given.from], given.from).toBeDefined();
          expect(changed[lift.exerciseId], lift.exerciseId).toBeDefined();
          expect(same.physiqueShift?.lifts).toMatchObject({
            [given.from]: changed[given.from],
            [lift.exerciseId]: changed[lift.exerciseId],
          });
        }
      });

      it('is given afresh on a day not begun, a lift pinned in it or not', () => {
        const short = run(day, { trigger: { type: 'duration', choice: 15 } });
        expect(short.workout.places).toBeUndefined();
        const [first] = allEntries(short.workout.blocks);
        const pinned = run(day, {
          ...short,
          trigger: { type: 'pin', entryId: first!.id, pinned: true },
          duration: 15,
        });
        const long = run(day, { workout: pinned.workout, constraints: pinned.constraints });
        expect(inSlot(long.workout, first!.slot!)?.pinned).toBe(true);
        expect(long.workout.places).toHaveLength(day.workout.places!.length);
      });

      it('leaves its sets on the lift in front, made easier or harder', () => {
        // The skull crusher's two on the lateral raise, five sets with them.
        const [, shaped] = LIFTERS[0]!;
        const five = shapedWeeks(shaped, 2).days.find((one) =>
          one.workout.places?.some(({ to }) => to !== undefined),
        )!;
        const given = five.workout.places!.find(({ to }) => to !== undefined)!;
        const lift = inSlot(five.workout, given.to!)!;
        const first = allEntries(five.workout.blocks)[0]!;
        const sets = (direction: 'easier' | 'harder', inFront: string) =>
          setsOf(
            run(five, {
              profile: shaped,
              trigger: { type: 'intensity', direction },
              completed: { ...begun, startedAt: five.now },
              currentEntryId: inFront,
            }).workout,
          )[lift.exerciseId];
        const had = setsOf(five.workout)[lift.exerciseId]!;
        expect(had).toBe(5);
        expect(sets('easier', lift.id)).toBe(had - 1);
        // As it has them with another lift in front.
        expect(sets('easier', first.id)).toBe(had - 1);
        // Five is the most.
        expect(sets('harder', lift.id)).toBe(had);
      });

      it('changes no lift of a workout begun, whatever length is picked', () => {
        for (const on of [day, took!]) {
          const [first] = allEntries(on.workout.blocks);
          for (const choice of [15, 30, 45] as const) {
            const after = run(on, {
              trigger: { type: 'duration', choice },
              completed: begun,
              currentEntryId: first!.id,
            }).workout;
            for (const one of allEntries(after.blocks)) {
              const was = inSlot(on.workout, one.slot!);
              if (was) expect(one.exerciseId, `${choice}`).toBe(was.exerciseId);
            }
          }
        }
      });
    });

    it('is said no more once its lift is skipped', () => {
      const skipped = change({ type: 'skip', entryId: came.id });
      const name = requireExercise(came.exerciseId).name;
      expect(lifts(skipped)).not.toContain(came.exerciseId);
      expect(
        skipped.explanation.fittingSteps.filter((step) => step.startsWith(`${name} in place of`)),
      ).toEqual([]);
    });
  });
});
