import { describe, expect, it } from 'vitest';
import { allExercises, requireExercise } from '../../catalog/exercises/catalog';
import { MUSCLE_IDS, type MuscleId } from '../../catalog/muscles/muscles';
import { addLocalDays } from '../../core/time/localDate';
import { createLocation, type LocationProfile } from '../../core/validation/location';
import type { UserProfile, Weekday } from '../../core/validation/profile';
import {
  GYM,
  aroundFive,
  clockAt,
  lifter,
  needToday,
  onDays,
  plannedWeeks,
  setsFor,
  withPhysiqueGoal,
  workingSetsOf,
  type PlannedDay,
} from '../../test/physiqueWeeks';
import { liftedAsPlanned } from '../planning/weeklyPlan';
import { emptyCompleted, emptyConstraints, recalibrate } from '../recalibration/recalibrate';
import type { CompletedWork, RecalibrationTrigger } from '../recalibration/types';
import { RULES } from '../rules/ruleTable';
import { physiqueEmphasis, withoutPhysique } from '../volume/physique';
import { asTheGoalsHadIt } from '../volume/physiqueShift';
import { latestWeeks, usualWeek, weeklyTargets } from '../volume/weeklyVolume';
import {
  allEntries,
  type GeneratedWorkout,
  type WorkoutBlock,
  type WorkoutEntry,
} from '../workout/types';
import { generateWorkout } from './generate';
import { setsPlacedOn } from './physiquePlace';
import { keepsWork, shareOf } from './physiqueSpare';

/**
 * A day with the Physique Goal, changed by the lifter before it or under way, beside the plan their
 * goals alone give it under the same change (docs/research/physique-delivery.md, "A day changed"). The
 * plans as they are first built are in physiquePlaces.plan.test.ts. Synthetic data only.
 */

const FOUR: Weekday[] = ['mon', 'tue', 'thu', 'fri'];
const FIVE: Weekday[] = ['mon', 'tue', 'wed', 'fri', 'sat'];
const on = (days: Weekday[], minutes: 45 | 60 | 75 | 90): UserProfile => {
  const own = onDays(lifter(), days);
  return { ...own, schedule: { ...own.schedule, typicalDurationMinutes: minutes } };
};
const noPairs = (own: UserProfile): UserProfile => ({
  ...own,
  techniques: { ...own.techniques, supersets: false },
});
const daysOf = (shaped: UserProfile, weeks: number, minuteOf?: () => number, place = GYM) => {
  const before = plannedWeeks(withoutPhysique(shaped), 3, [], 0, place, minuteOf).history;
  return plannedWeeks(shaped, weeks, before, 3, place, minuteOf).days;
};

/** The day as the goals alone plan it, from the log as they would have had it unless told. */
function goalsDay(
  shaped: UserProfile,
  day: PlannedDay,
  before = day.before.map(asTheGoalsHadIt),
): PlannedDay {
  const profile = withoutPhysique(shaped);
  const constraints = { ...day.constraints, carry: needToday(profile, before, day.now) };
  const { now } = day;
  const workout = generateWorkout({
    profile,
    location: GYM,
    history: before,
    now,
    duration: 'default',
    constraints,
  });
  return { ...day, before, constraints, workout };
}

const later = (now: string, minutes: number) =>
  new Date(Date.parse(now) + minutes * 60_000).toISOString();
/** The first lift done, a quarter of an hour in. */
const firstDone = ({ now, workout }: PlannedDay): CompletedWork => {
  const [first] = allEntries(workout.blocks);
  return {
    ...emptyCompleted(),
    startedAt: now,
    elapsedSeconds: 900,
    sets: first!.sets.map((set) => ({
      entryId: first!.id,
      exerciseId: first!.exerciseId,
      setIndex: set.index,
      kind: set.kind,
      reps: 8,
      weight: 100,
      rir: 2,
      completedAt: later(now, 5),
    })),
  };
};
interface Situation {
  /** Under way, its first lift done. */
  begun?: boolean;
  /** The lift in front, under way. */
  front?: string;
  /** So many sets of the lift in front are done. */
  started?: number;
  /** Its number of sets is the lifter's own choice. */
  byHand?: boolean;
  /** The lift the lifter pinned before the change. */
  pinned?: string;
  /** So many minutes in, where not a quarter of an hour. */
  minutes?: number;
  /** What waits for busy equipment, behind these. */
  postponed?: { exerciseId: string; after: string[] }[];
  /** Where the day is trained, if not at the gym. */
  place?: LocationProfile;
}
const liftIn = (workout: GeneratedWorkout, id: string | undefined) =>
  allEntries(workout.blocks).find((entry) => entry.exerciseId === id);
function changed(
  profile: UserProfile,
  day: PlannedDay,
  trigger: RecalibrationTrigger,
  {
    begun = false,
    front,
    started = 0,
    byHand = false,
    pinned,
    postponed = [],
    minutes = 15,
    place = GYM,
  }: Situation = {},
): GeneratedWorkout {
  const { workout } = day;
  const inFront = liftIn(workout, front);
  const current = inFront?.id ?? null;
  const done = { ...firstDone(day), elapsedSeconds: minutes * 60 };
  if (inFront) {
    const { id: entryId, exerciseId } = inFront;
    const its = inFront.sets.filter((set) => set.kind === 'working').slice(0, started);
    done.sets.push(
      ...its.map(({ index, kind }) => ({
        ...done.sets[0]!,
        entryId,
        exerciseId,
        setIndex: index,
        kind,
      })),
    );
  }
  const result = recalibrate({
    trigger,
    workout: {
      ...workout,
      blocks: workout.blocks.map((block) => ({
        ...block,
        entries: block.entries.map((entry) => ({
          ...entry,
          ...(entry.exerciseId === pinned ? { pinned: true } : {}),
          ...(byHand && entry.id === current ? { manual: { sets: true as const } } : {}),
        })),
      })),
    },
    completed: begun ? { ...done, currentEntryId: current } : emptyCompleted(),
    lockedEntryIds: [],
    currentEntryId: current,
    duration: 'default',
    profile,
    location: place,
    loading: { missingPlates: [] },
    history: day.before,
    constraints: { ...emptyConstraints(), ...day.constraints, postponed },
    reason: 'the lifter changed the day',
    timestamp: begun ? later(day.now, minutes) : day.now,
  });
  if (!result.ok) throw new Error(result.error);
  return result.workout;
}

const CHANGES: [string, (now: string) => RecalibrationTrigger][] = [
  ['easier', () => ({ type: 'intensity', direction: 'easier' })],
  ['harder', () => ({ type: 'intensity', direction: 'harder' })],
  ['45 minutes', () => ({ type: 'duration', choice: 45 })],
  ['30 minutes', () => ({ type: 'duration', choice: 30 })],
  ['to end in 45', (now) => ({ type: 'end-by', time: later(now, 45) })],
  ['to end in 30', (now) => ({ type: 'end-by', time: later(now, 30) })],
];

const CUSTOM: MuscleId[] = ['side-delts', 'calves', 'upper-chest'];
const THREE: Weekday[] = ['mon', 'wed', 'fri'];
const LIFTERS: [string, UserProfile, (() => number)?][] = [
  ['V-taper, four days', withPhysiqueGoal(on(FOUR, 60), 'v-taper')],
  ['V-taper, five days', withPhysiqueGoal(on(FIVE, 60), 'v-taper')],
  ['side delts, calves and upper chest', withPhysiqueGoal(on(FOUR, 60), 'custom', CUSTOM)],
  // Around five, no two days at the same time: a chin-up in front has two of the week's sets here.
  ['V-taper, four long days', withPhysiqueGoal(on(FOUR, 75), 'v-taper'), aroundFive(475)],
  ['V-taper, three long days', withPhysiqueGoal(on(THREE, 75), 'v-taper'), aroundFive(375)],
  ['the same three, short days', withPhysiqueGoal(on(FOUR, 45), 'custom', CUSTOM), aroundFive(445)],
  ['V-taper, three short days', withPhysiqueGoal(on(THREE, 45), 'v-taper'), aroundFive(345)],
];

/** The days of each, by their name. */
const trained = new Map<string, PlannedDay[]>();

for (const [name, shaped, minuteOf] of LIFTERS) {
  describe(`${name}: a day the lifter changes`, () => {
    const days = daysOf(shaped, 3, minuteOf).filter((day) => day.workout.places !== undefined);
    trained.set(name, days);
    const targets = weeklyTargets(withoutPhysique(shaped));
    const named = physiqueEmphasis(shaped);

    /** The muscles short of their week with a set or more less than the goals' plan gives them. */
    const short = (day: PlannedDay, is: GeneratedWorkout, was: GeneratedWorkout): string[] => {
      const weeks = latestWeeks(day.before, addLocalDays(day.now, 1));
      // Trained at another time every day, the log read back is not to the minute the one their goals
      // would have left, and two plans of half an hour can differ by a set: there the goals' plan is
      // the one the app itself read, which the days after go by too.
      const read = asTheGoalsHadIt(liftedAsPlanned(day.now, is)).entries;
      const theirs = (muscle: MuscleId) =>
        read.reduce((sum, { exerciseId, sets }) => {
          const share = shareOf(requireExercise(exerciseId), muscle);
          return sum + share * sets.filter((set) => set.kind === 'working').length;
        }, 0);
      return MUSCLE_IDS.flatMap((muscle) => {
        const has = setsFor(is, muscle);
        const had = Math.min(setsFor(was, muscle), minuteOf ? theirs(muscle) : Infinity);
        // One the physique names can have had its sets on another day: its last seven say.
        const usual = named[muscle] === undefined ? weeks : weeks.slice(0, 1);
        const week = Math.min(
          usualWeek(weeks.slice(0, 1), muscle, has),
          usualWeek(usual, muscle, has),
        );
        if (had - has < 1 || (week >= targets[muscle] && !keepsWork(muscle))) return [];
        return [`${muscle} ${had} > ${has}, ${week.toFixed(1)} of ${targets[muscle]}`];
      });
    };

    const liftFor = (day: PlannedDay, given: boolean) => {
      const place = day.workout.places?.find(({ to }) => (to !== undefined) === given);
      const slot = place?.to ?? place?.slot;
      const lift = allEntries(day.workout.blocks).find((entry) => place && entry.slot === slot);
      return { lift: lift?.exerciseId, from: place?.from };
    };
    /** The lift a place gave its sets to. */
    const taker = (day: PlannedDay) => liftFor(day, true).lift;
    const second = (day: PlannedDay) => allEntries(day.workout.blocks)[1]?.exerciseId;
    /** The last lift the week's need gave a set. */
    const needed = (day: PlannedDay) =>
      allEntries(day.workout.blocks)
        .slice(1)
        .filter(({ carried = 0 }) => carried > 0)
        .at(-1)?.exerciseId;
    /** The lift that came in for a place, and the one whose place it is. */
    const cameIn = (day: PlannedDay) => liftFor(day, false).lift;
    const stoodThere = (day: PlannedDay) => liftFor(day, false).from ?? '';
    // A situation of the day, and the goals' own day's where it is not the same.
    type Situated = [string, (day: PlannedDay) => Situation, ((day: PlannedDay) => Situation)?];
    const SITUATIONS: Situated[] = [
      ['before it is begun', () => ({})],
      ['under way, its first lift done', () => ({ begun: true })],
      ['under way, its second lift in front', (day) => ({ begun: true, front: second(day) })],
      [
        'under way, a lift with the week’s sets in front',
        (day) => ({ begun: true, front: needed(day) }),
      ],
      ['with the lift that took a place’s sets pinned', (day) => ({ pinned: taker(day) })],
      ['... and in front, under way', (day) => ({ begun: true, front: taker(day) })],
      [
        'under way, a lift that came in in front',
        (day) => ({ begun: true, front: cameIn(day) }),
        (day) => ({ begun: true, front: stoodThere(day) }),
      ],
      [
        '... with a set of it done',
        (day) => ({ begun: true, front: cameIn(day), started: 1 }),
        () => ({ begun: true }),
      ],
    ];
    // Pinned, it is the lifter's own, and another lift may make room for it, as for any they pin.
    const PINNED: Situated[] = [false, true].map((begun) => [
      `a lift that came in pinned, ${begun ? 'under way' : 'before it is begun'}`,
      (day) => ({ begun, pinned: cameIn(day) }),
      () => ({ begun }),
    ]);

    /** Each day changed each way, beside the goals' own plan of it changed the same. */
    interface Beside {
      day: PlannedDay;
      what: string;
      is: GeneratedWorkout;
      was: GeneratedWorkout;
    }
    const read = new Map<string, Beside[]>();
    const besideTheirs = ([situated, of, there]: Situated): Beside[] => {
      const found = read.get(situated);
      if (found) return found;
      const all = days.flatMap((day) => {
        const goals = goalsDay(shaped, day);
        const situation = of(day);
        const theirs = there ? there(day) : situation;
        // Beside the goals' plan of a day they too have the lift on, in its place and with its drop set
        // or without as here, or the two are not alike.
        const alike = (id: string) => {
          const [lift, here] = [goals, day].map(({ workout }) => liftIn(workout, id));
          if (!lift || there) return lift !== undefined;
          return lift.slot === here?.slot && lift.dropSet === here?.dropSet;
        };
        const own = [theirs.front, theirs.pinned].filter((id) => id !== undefined);
        if (!own.every(alike)) return [];
        return CHANGES.map(([what, trigger]) => {
          const at = trigger(situation.begun ? later(day.now, 15) : day.now);
          const is = changed(shaped, day, at, situation);
          return { day, what, is, was: changed(withoutPhysique(shaped), goals, at, theirs) };
        });
      });
      read.set(situated, all);
      return all;
    };

    it.each(SITUATIONS)('%s: no muscle short of its week pays for it', (...situation) => {
      // The owner, 2026-12-24: "Physique emphasis should never result in neglecting other muscles."
      expect(days.length).toBeGreaterThan(2);
      const costs = besideTheirs(situation).flatMap(({ day, what, is, was }) =>
        short(day, is, was).map((line) => `${day.now} ${what}: ${line}`),
      );
      expect(costs).toEqual([]);
    });

    it.each([...SITUATIONS, ...PINNED])(
      '%s: no longer, nor past a session’s sets for a muscle',
      (...situation) => {
        const direct = (workout: GeneratedWorkout, muscle: MuscleId) =>
          allEntries(workout.blocks)
            .filter((entry) => requireExercise(entry.exerciseId).primaryMuscles.includes(muscle))
            .reduce((sum, entry) => sum + workingSetsOf(workout, entry.exerciseId), 0);
        const over = besideTheirs(situation).flatMap(({ day, what, is, was }) => {
          const minutes = is.duration.estimatedMinutes;
          // The time fit's own minute over the length.
          const most = Math.max(was.duration.estimatedMinutes, is.duration.targetMinutes + 1);
          const long = minutes > most;
          const many = MUSCLE_IDS.filter((muscle) => {
            const sets = direct(is, muscle);
            const theirs = Math.max(direct(was, muscle), direct(day.workout, muscle));
            return sets > Math.max(RULES.carryMuscleSets.value, theirs);
          });
          return [...(long ? [`${minutes} minutes`] : []), ...many].map(
            (line) => `${day.now} ${what}: ${line}`,
          );
        });
        expect(over).toEqual([]);
      },
    );

    it.each(PINNED)('%s: stays, with two sets or more', (...situation) => {
      // To end by a time, a lift goes down to one, as any may.
      const off = besideTheirs(situation).flatMap(({ day, what, is }) => {
        const lift = cameIn(day);
        const sets = lift === undefined ? Infinity : workingSetsOf(is, lift);
        return sets >= (what.startsWith('to end') ? 1 : 2) ? [] : [`${day.now} ${what}: ${sets}`];
      });
      expect(off).toEqual([]);
    });

    it.each(PINNED)('%s: made easier, puts out only a lift that gave its place', (...situation) => {
      const gone = besideTheirs(situation).flatMap(({ day, what, is, was }) => {
        const gave = new Set([stoodThere(day), ...(is.places ?? []).map(({ from }) => from)]);
        return allEntries(what === 'easier' ? was.blocks : [])
          .filter(({ exerciseId }) => !gave.has(exerciseId) && !liftIn(is, exerciseId))
          .map(({ exerciseId }) => `${day.now}: ${exerciseId}`);
      });
      expect(gone).toEqual([]);
    });

    it('says of a place a lift came in for the sets that lift has', () => {
      // A place that said two where the lift had four was asked again as two: no rule read the others.
      const off = [...SITUATIONS, ...PINNED].flatMap(besideTheirs).flatMap(({ day, what, is }) =>
        (is.places ?? []).flatMap(({ slot, to, sets }) => {
          const lift = allEntries(is.blocks).find((entry) => entry.slot === slot);
          if (to !== undefined || !lift) return [];
          const has = workingSetsOf(is, lift.exerciseId) - setsPlacedOn(is.places, slot);
          return has === sets ? [] : [`${day.now} ${what}: ${sets} for ${has}`];
        }),
      );
      expect(off).toEqual([]);
    });

    it('keeps the lift in front its sets where nothing changed', () => {
      // The week's need gave a chin-up a second set, and the goals' plan has one: it waits its turn
      // while the goals' sets go in, and is back after them. (One another lift gave for it goes home
      // where the lift that gave it is planned again: docs/research/physique-delivery.md, Known limits.)
      const same: RecalibrationTrigger = { type: 'duration', choice: 'default' };
      const lost = days.flatMap((day) => {
        const placed = new Set(day.workout.places?.flatMap(({ to, slot }) => [to, slot]));
        return allEntries(day.workout.blocks)
          .filter(
            ({ carried = 0, carriedFrom, slot }) =>
              carried > 0 && !carriedFrom && !placed.has(slot),
          )
          .flatMap(({ exerciseId }) => {
            const again = changed(shaped, day, same, { begun: true, front: exerciseId });
            const [has, had] = [again, day.workout].map((one) => workingSetsOf(one, exerciseId));
            return has === had ? [] : [`${day.now} ${exerciseId}: ${had} > ${has}`];
          });
      });
      expect(lost).toEqual([]);
    });

    it('... and one a place gave its sets to, with the place', () => {
      // But for one day: behind its time, where each of two places had the minutes the other left it.
      // Asked one by one, neither has them, and both go home.
      const apart = name === 'V-taper, five days' ? ['2026-08-12 lateral-raise: 2 > 0'] : [];
      const same: RecalibrationTrigger = { type: 'duration', choice: 'default' };
      const lost = days.flatMap((day) => {
        const [first, ...rest] = allEntries(day.workout.blocks);
        return rest.flatMap(({ exerciseId, slot }) => {
          const had = setsPlacedOn(day.workout.places, slot);
          if (had === 0 || slot === first!.slot) return [];
          const again = changed(shaped, day, same, { begun: true, front: exerciseId });
          const has = setsPlacedOn(again.places, slot);
          const what = `${day.now.slice(0, 10)} ${exerciseId}`;
          return has === had ? [] : [`${what}: ${had} > ${has}`];
        });
      });
      expect(lost).toEqual(apart);
    });

    it('gives the lift that took a place’s sets its own first on a harder day', () => {
      // Four of its own and the two it was given would be six: the place has one of them.
      const pinned = SITUATIONS.find(([situated]) => situated.endsWith('pinned'))!;
      const off = besideTheirs(pinned).flatMap(({ day, what, is, was }) => {
        const [has, had] = [is, was].map((one) => liftIn(one, taker(day)));
        const placed = setsPlacedOn(is.places, has?.slot);
        if (what !== 'harder' || !has || !had || placed === 0) return [];
        const own = (workout: GeneratedWorkout, { exerciseId, carried = 0 }: WorkoutEntry) =>
          workingSetsOf(workout, exerciseId) - carried;
        return own(is, has) - placed === own(was, had) ? [] : [`${day.now} ${has.exerciseId}`];
      });
      expect(off).toEqual([]);
    });

    it('marks the week’s sets on a lift left without its place as the goals’ plan has them', () => {
      const pinned = SITUATIONS.filter(([situated]) => /pinned|and in front/.test(situated));
      const off = pinned.flatMap(besideTheirs).flatMap(({ day, what, is, was }) => {
        const [has, had] = [is, was].map((one) => liftIn(one, taker(day)));
        if (!has || !had || setsPlacedOn(is.places, has.slot) > 0) return [];
        const same = workingSetsOf(is, has.exerciseId) === workingSetsOf(was, had.exerciseId);
        return !same || has.carried === had.carried
          ? []
          : [`${day.now} ${what}: ${has.exerciseId}`];
      });
      expect(off).toEqual([]);
    });

    it('leaves the lift that took a place’s sets those done, and a count the lifter chose', () => {
      const lost = days.flatMap((day) => {
        const lift = liftIn(day.workout, taker(day));
        if (!lift) return [];
        const { exerciseId } = lift;
        const sets = workingSetsOf(day.workout, exerciseId);
        return CHANGES.flatMap(([what, trigger]) => {
          const at = trigger(later(day.now, 15));
          const by = { begun: true, front: exerciseId };
          const most = workingSetsOf(
            changed(shaped, day, at, { ...by, started: sets - 1 }),
            exerciseId,
          );
          const hand = workingSetsOf(changed(shaped, day, at, { ...by, byHand: true }), exerciseId);
          return most >= sets - 1 && hand === sets
            ? []
            : [`${day.now} ${what}: ${most}, ${hand} of ${sets}`];
        });
      });
      expect(lost).toEqual([]);
    });

    it('has no set of the physique’s left where the lift it went to is skipped', () => {
      // The set comes home as the raise is skipped, and the days after read the curl with its own alone.
      const off = days.flatMap((day) => {
        const entries = allEntries(day.workout.blocks);
        const took = entries.find(({ carriedFrom }) => carriedFrom);
        const gave = entries.find(({ gave: to }) => to !== undefined);
        if (!took || !gave) return [];
        const is = changed(shaped, day, { type: 'skip', entryId: took.id });
        const [has, had] = [is, day.workout].map((one) => workingSetsOf(one, gave.exerciseId));
        const left = is.physiqueShift?.lifts[gave.exerciseId];
        return has! > had! && left
          ? [`${day.now} ${gave.exerciseId}: ${JSON.stringify(left)}`]
          : [];
      });
      expect(off).toEqual([]);
    });

    it('keeps a lift that came in once it is begun, whatever becomes of its place', () => {
      const gone = days.flatMap((day) => {
        const { lift } = liftFor(day, false);
        if (lift === undefined) return [];
        return CHANGES.flatMap(([what, trigger]) => {
          const at = trigger(later(day.now, 15));
          const is = changed(shaped, day, at, { begun: true, front: lift, started: 1 });
          return liftIn(is, lift) ? [] : [`${day.now} ${what}: ${lift}`];
        });
      });
      expect(gone).toEqual([]);
    });

    // Trained at the same hour every day, or the week's need is not read alike.
    if (minuteOf) return;
    it.each([
      ['before it is begun', false],
      ['under way, its first lift done', true],
    ])('%s: the days after it read it as the goals alone would have had it', (_, begun) => {
      // What the physique changed is read anew at each change: kept from the plan as it was first
      // built, a pushdown back in its place read as seven sets, the three it had given put back on top.
      const setsOf = (workout: GeneratedWorkout, now: string) =>
        Object.fromEntries(
          asTheGoalsHadIt(liftedAsPlanned(now, workout)).entries.map((entry) => [
            entry.exerciseId,
            entry.sets.filter((set) => set.kind === 'working').length,
          ]),
        );
      const off = days.flatMap((day) => {
        const goals = goalsDay(shaped, day);
        return CHANGES.flatMap(([what, trigger]) => {
          const at = trigger(begun ? later(day.now, 15) : day.now);
          const is = setsOf(changed(shaped, day, at, { begun }), day.now);
          const was = setsOf(changed(withoutPhysique(shaped), goals, at, { begun }), day.now);
          return JSON.stringify(Object.entries(is).sort()) ===
            JSON.stringify(Object.entries(was).sort())
            ? []
            : [`${day.now} ${what}: ${JSON.stringify(is)} for ${JSON.stringify(was)}`];
        });
      });
      expect(off).toEqual([]);
    });
  });
}

/** One with every lift in a row of its own. */
const UNPAIRED: (typeof LIFTERS)[number] = [
  'V-taper, no supersets',
  withPhysiqueGoal(noPairs(on(FOUR, 60)), 'v-taper'),
];
trained.set(
  UNPAIRED[0],
  daysOf(UNPAIRED[1], 3).filter((day) => day.workout.places !== undefined),
);
const cameBack: string[] = [];
describe.each([...LIFTERS, UNPAIRED])(
  '%s: a lift the lifter leaves out or swaps',
  (name, shaped) => {
    // Changed in place, the day is not planned again: with the bench press skipped the triceps ended at
    // eight sets of ten, their pushdown's place gone to the raise, where the goals' own day had eleven.
    const targets = weeklyTargets(withoutPhysique(shaped));
    const setsOf = (plan: GeneratedWorkout) =>
      new Map(
        allEntries(plan.blocks).map((one) => [one.exerciseId, workingSetsOf(plan, one.exerciseId)]),
      );
    const direct = (plan: GeneratedWorkout, muscle: MuscleId) =>
      [...setsOf(plan)].reduce(
        (sum, [id, sets]) => sum + (requireExercise(id).primaryMuscles.includes(muscle) ? sets : 0),
        0,
      );
    const swapFor = (entry: WorkoutEntry, days: GeneratedWorkout[]) => {
      const [muscle] = requireExercise(entry.exerciseId).primaryMuscles;
      const had = new Set(days.flatMap((plan) => [...setsOf(plan).keys()]));
      return allExercises().find((one) => !had.has(one.id) && one.primaryMuscles[0] === muscle)?.id;
    };
    /** The day and the goals' own after the same change to a lift both have; none where it is refused. */
    const both = (day: PlannedDay, id: string, swap: boolean, situation: Situation) => {
      const goals = goalsDay(shaped, day);
      const [its, theirs] = [liftIn(day.workout, id)!, liftIn(goals.workout, id)];
      const to = swap ? swapFor(its, [day.workout, goals.workout]) : undefined;
      if (!theirs || (swap && !to)) return null;
      const trigger = (entryId: string): RecalibrationTrigger =>
        to ? { type: 'replace', entryId, exerciseId: to } : { type: 'skip', entryId };
      let was: GeneratedWorkout;
      try {
        was = changed(withoutPhysique(shaped), goals, trigger(theirs.id), situation);
      } catch {
        return null;
      }
      return { is: changed(shaped, day, trigger(its.id), situation), was, to };
    };

    it.each([
      ['left out before it', false, {}],
      ['swapped before it', true, {}],
      ['left out under way', false, { begun: true }],
      ['swapped under way', true, { begun: true }],
      // With ten minutes of the hour left the day is still read as it stands, not as cut to them.
      ['left out behind time', false, { begun: true, minutes: 50 }],
    ])('%s, leaves no muscle short for the physique', (_, swap, situation: Situation) => {
      let looked = 0;
      for (const day of trained.get(name)!) {
        const weeks = latestWeeks(day.before, addLocalDays(day.now, 1));
        const [first] = allEntries(day.workout.blocks);
        const [before, shift] = [setsOf(day.workout), day.workout.physiqueShift?.lifts ?? {}];
        for (const id of before.keys()) {
          if (situation.begun && id === first!.exerciseId) continue;
          const after = both(day, id, swap, situation);
          if (!after) continue;
          looked += 1;
          const { is, was, to } = after;
          const what = `${day.now.slice(0, 10)} ${id}`;
          if (to) expect(liftIn(is, to), what).toBeDefined();
          const { targetMinutes } = day.workout.duration;
          expect(is.duration.targetMinutes, what).toBe(targetMinutes);
          for (const muscle of MUSCLE_IDS) {
            const [has, had] = [setsFor(is, muscle), setsFor(was, muscle)];
            const week = usualWeek(weeks.slice(0, 1), muscle, has);
            if (had - has >= 1)
              expect(week, `${what}: ${muscle}`).toBeGreaterThanOrEqual(targets[muscle]);
            const most = Math.max(
              RULES.carryMuscleSets.value,
              direct(was, muscle),
              direct(day.workout, muscle),
            );
            expect(direct(is, muscle), `${what}: ${muscle} today`).toBeLessThanOrEqual(most);
          }
          // Nothing else of the day is planned again: no lift comes in or takes a set for it.
          const theirs = setsOf(was);
          for (const [lift, sets] of setsOf(is)) {
            if (lift === to) continue;
            const own = Math.max(before.get(lift) ?? 0, theirs.get(lift) ?? 0);
            expect(sets, `${what}: ${lift}`).toBeLessThanOrEqual(own);
          }
          for (const [lift, sets] of before) {
            if (lift === id || shift[lift] !== undefined) continue;
            const left = setsOf(is).get(lift) ?? 0;
            expect(left, `${what}: ${lift}`).toBeGreaterThanOrEqual(
              Math.min(sets, theirs.get(lift) ?? sets) - 1,
            );
          }
          // The days after read a lift left out as left out, one that had given a set too.
          if (!swap) {
            const read = asTheGoalsHadIt(liftedAsPlanned(day.now, is)).entries;
            expect(
              read.map(({ exerciseId }) => exerciseId),
              what,
            ).not.toContain(id);
          }
        }
      }
      expect(looked).toBeGreaterThan(0);
    });

    it('is planned again by the time the day has, not by what is left of its length', () => {
      // Fifty minutes in with one lift done, a skip leaves the rest: no other lift went for the time.
      for (const day of trained.get(name)!) {
        const [first, ...rest] = allEntries(day.workout.blocks);
        for (const entry of rest) {
          const late = { begun: true, minutes: 50 };
          const is = changed(shaped, day, { type: 'skip', entryId: entry.id }, late);
          const what = `${day.now.slice(0, 10)} ${entry.exerciseId}`;
          expect(liftIn(is, first!.exerciseId), what).toBeDefined();
          expect(allEntries(is.blocks).length, what).toBeGreaterThanOrEqual(rest.length);
        }
      }
    });

    it('leaves a lift added by hand as the lifter added it, one the physique had put out too', () => {
      for (const day of trained.get(name)!) {
        const had = new Set(setsOf(day.workout).keys());
        const gave = Object.keys(day.workout.physiqueShift?.lifts ?? {}).filter(
          (id) => !had.has(id),
        );
        const more = allExercises().filter(({ id }) => !had.has(id) && !gave.includes(id));
        const named = more
          .filter(({ primaryMuscles: [first] }) => first === 'side-delts')
          .slice(0, 2);
        for (const exerciseId of [...gave, ...named.map(({ id }) => id)]) {
          const [muscle] = requireExercise(exerciseId).primaryMuscles;
          const is = changed(shaped, day, {
            type: 'add-exercise',
            exerciseId,
            muscle: muscle!,
            sets: 3,
          });
          const what = `${day.now.slice(0, 10)} ${exerciseId}`;
          const now = allEntries(is.blocks).map((one) => one.exerciseId);
          expect(workingSetsOf(is, exerciseId), what).toBe(3);
          expect(new Set(now).size, what).toBe(now.length);
          const lost = [...had].filter((id) => !now.includes(id));
          for (const id of lost)
            expect(day.workout.physiqueShift?.lifts, what).toHaveProperty([id]);
        }
      }
    });

    it('leaves the day as it was for a set more by hand, and that set through a lift left out', () => {
      for (const day of trained.get(name)!) {
        const lifts = allEntries(day.workout.blocks);
        for (const [at, { id: entryId, exerciseId }] of lifts.entries()) {
          const its = workingSetsOf(day.workout, exerciseId) + 1;
          const what = `${day.now.slice(0, 10)} ${exerciseId}`;
          const more = setsOf(day.workout).set(exerciseId, its);
          const is = changed(shaped, day, { type: 'sets', entryId, workingDelta: 1 });
          expect(setsOf(is), what).toEqual(more);
          // The coach's fewer reps over more sets, too.
          const fewer = { type: 'rep-range', entryId, reps: [5, 7], workingDelta: 1 } as const;
          expect(setsOf(changed(shaped, day, { ...fewer, reps: [5, 7] })), what).toEqual(more);
          const other = lifts[(at + 1) % lifts.length]!;
          const without = changed(
            shaped,
            { ...day, workout: is },
            { type: 'skip', entryId: other.id },
          );
          expect(workingSetsOf(without, exerciseId), `${what}, no ${other.exerciseId}`).toBe(its);
        }
      }
    });

    it('leaves a count set by hand as the lifter set it', () => {
      for (const day of trained.get(name)!) {
        for (const { id, exerciseId } of allEntries(day.workout.blocks)) {
          const sets = workingSetsOf(day.workout, exerciseId);
          for (const workingDelta of [-1, 1] as const) {
            if (sets + workingDelta < 1) continue;
            const is = changed(shaped, day, { type: 'sets', entryId: id, workingDelta });
            const what = `${day.now.slice(0, 10)} ${exerciseId} ${workingDelta}`;
            expect(workingSetsOf(is, exerciseId), what).toBe(sets + workingDelta);
          }
        }
      }
    });

    it('keeps the rows in the order the lifter has them, by hand or behind busy equipment', () => {
      for (const day of trained.get(name)!) {
        const [first, second, third, ...others] = day.workout.blocks;
        const busy = {
          exerciseId: second!.entries[0]!.exerciseId,
          after: third!.entries.map(({ exerciseId }) => exerciseId),
        };
        const ways = [
          { rows: [first!, ...[...others].reverse(), third!, second!], postponed: [] },
          { rows: [first!, third!, second!, ...others], postponed: [busy] },
        ];
        for (const { rows, postponed } of ways) {
          const own = { ...day, workout: { ...day.workout, blocks: rows } };
          const had = allEntries(rows);
          for (const entry of had) {
            const is = changed(shaped, own, { type: 'skip', entryId: entry.id }, { postponed });
            const what = `${day.now.slice(0, 10)} ${entry.exerciseId}`;
            const left = allEntries(is.blocks);
            const back = left.filter(({ exerciseId }) => !liftIn(own.workout, exerciseId));
            cameBack.push(...back.map(({ exerciseId }) => exerciseId));
            // Only what the goals had: a raise of the physique's left out brings no other raise.
            const gave = day.workout.physiqueShift?.lifts ?? {};
            for (const { exerciseId } of back) expect(gave, what).toHaveProperty([exerciseId]);
            expect(is.duration.targetMinutes, what).toBe(day.workout.duration.targetMinutes);
            const rest = had.filter((one) => one !== entry);
            const at = left
              .map(({ id, slot }) => rest.findIndex((one) => one.id === id || one.slot === slot))
              .filter((index) => index >= 0);
            expect(at, what).toEqual([...at].sort((a, b) => a - b));
            // A superset stays one, but where the lift that came back cannot be paired, or one is out.
            const lifts = (row: WorkoutBlock) => row.entries.map(({ exerciseId }) => exerciseId);
            const now = is.blocks.map((row) => lifts(row).join());
            for (const row of rows) {
              const whole = lifts(row).every((id) => liftIn(is, id) !== undefined);
              if (whole) expect(now, what).toContain(lifts(row).join());
            }
            for (const { kind, label, entries } of is.blocks) {
              if (kind !== 'superset') continue;
              const [a, b] = entries.map(({ exerciseId }) => requireExercise(exerciseId).name);
              expect(label).toBe(`A1 ${a} + A2 ${b}`);
            }
          }
        }
      }
    });
  },
);

it('a superset ends where the lift that comes back works what its other one works', () => {
  // The curl whose place the pulldown had, back beside the curl the pulldown was paired with.
  const [name, shaped] = LIFTERS[0]!;
  const day = trained.get(name)!.find(({ now }) => now.startsWith('2026-08-04'))!;
  const pair = ['straight-arm-pulldown', 'ez-bar-curl'].map((id) => liftIn(day.workout, id)!);
  const row = (entries: WorkoutEntry[]): WorkoutBlock => ({
    id: entries.map(({ id }) => id).join('-'),
    kind: entries.length > 1 ? 'superset' : 'straight',
    label: 'as laid out',
    entries,
    rounds: 3,
    restBetweenRoundsSeconds: 60,
  });
  const others = allEntries(day.workout.blocks).filter((entry) => !pair.includes(entry));
  const blocks = [...others.map((entry) => row([entry])), row(pair)];
  const skip = { type: 'skip', entryId: liftIn(day.workout, 'chin-up')!.id } as const;
  const is = changed(shaped, { ...day, workout: { ...day.workout, blocks } }, skip);
  const rows = is.blocks.map(({ entries }) => entries.map((entry) => entry.exerciseId).join());
  expect(rows).toEqual(expect.arrayContaining(['dumbbell-curl', 'ez-bar-curl']));
});

it('a lift comes back on some of them', () => {
  expect(cameBack.length).toBeGreaterThan(0);
});

it('a place whose lift this copy of the app does not know leaves the day one that can be changed', () => {
  const [name, shaped] = LIFTERS[0]!;
  const day = trained
    .get(name)!
    .find(({ workout }) => workout.places?.some(({ to }) => to === undefined))!;
  const places = day.workout.places!.map((place) => ({ ...place, from: 'a-lift-of-another-copy' }));
  const { slot } = places.find(({ to }) => to === undefined)!;
  const came = allEntries(day.workout.blocks).find((entry) => entry.slot === slot)!;
  const strange = { ...day, workout: { ...day.workout, places } };
  for (const [, change] of CHANGES) {
    expect(() =>
      changed(shaped, strange, change(later(day.now, 15)), { begun: true }),
    ).not.toThrow();
  }
  const front = { begun: true, front: came.exerciseId, started: 1 };
  const same = changed(shaped, strange, { type: 'duration', choice: 'default' }, front);
  expect(liftIn(same, came.exerciseId)).toBeDefined();
});

describe('single days of the lifters above, under way', () => {
  const again = (name: string, date: string, what: string, situation: Situation) => {
    const [, shaped] = LIFTERS.find(([one]) => one === name)!;
    const day = trained.get(name)!.find(({ now }) => now.startsWith(date))!;
    const now = later(day.now, 15);
    const trigger = CHANGES.find(([one]) => one === what)?.[1](now);
    const is = changed(shaped, day, trigger ?? { type: 'duration', choice: 'default' }, {
      begun: true,
      ...situation,
    });
    const sets = Object.fromEntries(
      allEntries(is.blocks).map(({ exerciseId }) => [exerciseId, workingSetsOf(is, exerciseId)]),
    );
    return { is, sets };
  };

  describe('a set of the week’s that a lift in front has over the goals’ own', () => {
    it('waits for the place’s, and for room in the day', () => {
      // The chin-up's fourth, for the lats: kept through the change, it left the pulldown that came in
      // for them two sets of its three; put back past the day's length, two minutes more than theirs.
      const { is, sets } = again('V-taper, five days', '2026-07-29', 'nothing', {
        front: 'chin-up',
      });
      expect(sets).toMatchObject({ 'chin-up': 3, 'straight-arm-pulldown': 3 });
      expect(is.duration.estimatedMinutes).toBeLessThanOrEqual(45);
    });

    it('... and is put back where there is some', () => {
      const { sets } = again('V-taper, five days', '2026-08-04', 'nothing', {
        front: 'cable-lateral-raise',
        started: 1,
      });
      expect(sets['cable-lateral-raise']).toBe(5);
    });

    it('... as far as a session holds sets for its muscles', () => {
      // Harder, the other presses and the fly have the front delts at their eleven.
      const { is, sets } = again('V-taper, four days', '2026-07-27', 'harder', {
        front: 'incline-dumbbell-press',
      });
      expect(sets['incline-dumbbell-press']).toBe(3);
      expect(setsFor(is, 'front-delts')).toBe(RULES.carryMuscleSets.value);
    });
  });

  it('the week’s sets go where the goals’ own plan has them, as many on each lift', () => {
    // One on the fly and two on the raise: with the first that fits on any lift the goals give one, the
    // chest had two of them and the side delts one.
    const { sets } = again('side delts, calves and upper chest', '2026-08-11', 'nothing', {
      front: 'dumbbell-shoulder-press',
      started: 1,
    });
    expect(sets).toMatchObject({ 'cable-fly': 4, 'cable-lateral-raise': 5 });
  });

  it('a lift that came in keeps on a harder day the sets its place still has', () => {
    const { is, sets } = again('V-taper, four days', '2026-07-30', 'harder', {
      front: 'straight-arm-pulldown',
    });
    expect(sets['straight-arm-pulldown']).toBe(2);
    expect(is.places).toContainEqual(
      expect.objectContaining({ slot: 4, from: 'cable-triceps-pushdown', sets: 2 }),
    );
  });

  it('between two muscles it names, a lift begun is not cut for the other’s higher target', () => {
    // The lats have the ten of the goals' week without the chin-up; the V-taper asks fifteen.
    const { sets } = again('V-taper, four long days', '2026-08-03', '30 minutes', {
      front: 'cable-lateral-raise',
      started: 1,
    });
    expect(sets['cable-lateral-raise']).toBe(3);
  });

  it('a lift whose place went home has the week’s set among those it keeps', () => {
    const { is } = again('the same three, short days', '2026-07-31', 'nothing', {
      front: 'lateral-raise',
      started: 1,
    });
    expect(is.places ?? []).toEqual([]);
    expect(liftIn(is, 'lateral-raise')).toMatchObject({ carried: 1 });
  });
});

describe('a lift left out or swapped, and the lifts the physique has nothing to do with', () => {
  const setsOf = ({ blocks }: GeneratedWorkout) =>
    Object.fromEntries(
      allEntries(blocks).map((one) => [
        one.exerciseId,
        one.sets.filter((set) => set.kind === 'working').length,
      ]),
    );
  const dayOn = (days: PlannedDay[], date: string) => days.find(({ now }) => now.startsWith(date))!;

  it('keep the week’s set the plan gave them', () => {
    // The raise swapped for an Arnold press: the incline press keeps its fourth set. The Arnold press
    // gives back one of the five the raise had: with them all the front delts are past one session's.
    const shaped = withPhysiqueGoal(on(FOUR, 60), 'v-taper');
    const day = dayOn(daysOf(shaped, 1, aroundFive(460)), '2026-07-27');
    const entryId = liftIn(day.workout, 'lateral-raise')!.id;
    const is = changed(shaped, day, { type: 'replace', entryId, exerciseId: 'arnold-press' });
    expect(liftIn(day.workout, 'incline-dumbbell-press')).toMatchObject({ carried: 1 });
    expect(setsOf(day.workout)['lateral-raise']).toBe(5);
    expect(setsOf(is)).toMatchObject({ 'incline-dumbbell-press': 4, 'arnold-press': 4 });
  });

  it('... and a count set by hand its own, with another lift swapped after it', () => {
    const shaped = withPhysiqueGoal(on(FOUR, 60), 'v-taper');
    const day = dayOn(daysOf(shaped, 2), '2026-07-30');
    const fly = liftIn(day.workout, 'rear-delt-fly')!;
    expect(fly.carried).toBeGreaterThan(0);
    const workout = changed(shaped, day, { type: 'sets', entryId: fly.id, workingDelta: 1 });
    expect(workingSetsOf(workout, 'rear-delt-fly')).toBe(6);
    const entryId = liftIn(workout, 'straight-arm-pulldown')!.id;
    for (const exerciseId of ['pull-up', 'lat-pulldown']) {
      const is = changed(shaped, { ...day, workout }, { type: 'replace', entryId, exerciseId });
      expect(workingSetsOf(is, 'rear-delt-fly'), exerciseId).toBe(6);
    }
  });

  it('... and one swapped in the sets of the lift it came for', () => {
    const SIX: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const shaped = withPhysiqueGoal(on(SIX, 90), 'v-taper');
    const day = dayOn(daysOf(shaped, 3, aroundFive(461)), '2026-08-13');
    expect(setsOf(day.workout)['lateral-raise']).toBe(5);
    const entryId = liftIn(day.workout, 'lateral-raise')!.id;
    const is = changed(shaped, day, { type: 'replace', entryId, exerciseId: 'arnold-press' });
    expect(setsOf(is)['arnold-press']).toBe(5);
  });

  it('... and the two that gave theirs are not given them again beside the lift that has them', () => {
    // At home, the bench press left out: read with the five sets it has today, the incline press had
    // five under the goals alone too, and the curl and the triceps' lift their third back besides.
    const equipment = ['dumbbells', 'adjustable-bench', 'flat-bench', 'resistance-bands'];
    const place = createLocation({ id: 'home', name: 'Home', kind: 'home', equipment }, clockAt(1));
    const shaped = withPhysiqueGoal(on(FOUR, 60), 'v-taper');
    const day = dayOn(daysOf(shaped, 3, aroundFive(464), place), '2026-08-10');
    const entryId = liftIn(day.workout, 'dumbbell-bench-press')!.id;
    const is = changed(shaped, day, { type: 'skip', entryId }, { place });
    const rest = setsOf(day.workout);
    delete rest['dumbbell-bench-press'];
    expect(rest).toMatchObject({ 'incline-dumbbell-press': 5, 'dumbbell-curl': 2 });
    expect(setsOf(is)).toEqual(rest);
  });

  it('gives the slot of a lift left out back to the lift it came for, not to another like it', () => {
    const shaped = withPhysiqueGoal(on(FIVE, 75), 'upper-body');
    const day = dayOn(daysOf(shaped, 3), '2026-08-12');
    const had = allEntries(day.workout.blocks).map(({ exerciseId }) => exerciseId);
    expect(day.workout.places).toContainEqual(expect.objectContaining({ from: 'hammer-curl' }));
    const entryId = liftIn(day.workout, 'pec-deck')!.id;
    const is = changed(shaped, day, { type: 'skip', entryId });
    const own = [...had.filter((id) => id !== 'pec-deck'), 'hammer-curl'];
    expect(allEntries(is.blocks).map(({ exerciseId }) => exerciseId)).toEqual(own);
  });
});

describe('the physique turned off with the workout under way', () => {
  const shaped = withPhysiqueGoal(on(FOUR, 60), 'v-taper');
  const plain = withoutPhysique(shaped);
  const day = daysOf(shaped, 3).find((one) =>
    one.workout.places?.some(({ to }) => to === undefined),
  )!;
  const place = day.workout.places!.find(({ to }) => to === undefined)!;
  const came = allEntries(day.workout.blocks).find((entry) => entry.slot === place.slot)!;
  const same: RecalibrationTrigger = { type: 'duration', choice: 'default' };

  it('leaves nothing of it in the plan, nor in what the days after read', () => {
    // From the log as it was trained, the need read anew without the physique.
    const own = goalsDay(shaped, day, day.before);
    const off = changed(plain, { ...own, workout: day.workout }, same, { begun: true });
    expect(off.places ?? []).toEqual([]);
    expect(off.physiqueShift).toBeUndefined();
    const sets = (workout: GeneratedWorkout) =>
      allEntries(workout.blocks).map(({ exerciseId }) => [
        exerciseId,
        workingSetsOf(workout, exerciseId),
      ]);
    expect(sets(off)).toEqual(sets(changed(plain, own, same, { begun: true })));
  });

  it('still knows a lift begun as the physique’s, for the days after', () => {
    // A set of the lift that came in is done: it stays, and the days after read the one it put out.
    const first = came.sets.find((set) => set.kind === 'working')!;
    const done = firstDone(day);
    const result = recalibrate({
      trigger: same,
      workout: day.workout,
      completed: {
        ...done,
        sets: [
          ...done.sets,
          {
            ...done.sets[0]!,
            entryId: came.id,
            exerciseId: came.exerciseId,
            setIndex: first.index,
          },
        ],
      },
      lockedEntryIds: [],
      currentEntryId: came.id,
      duration: 'default',
      profile: plain,
      location: GYM,
      loading: { missingPlates: [] },
      history: day.before,
      constraints: { ...emptyConstraints(), ...day.constraints },
      reason: 'the physique turned off',
      timestamp: later(day.now, 15),
    });
    if (!result.ok) throw new Error(result.error);
    const { workout } = result;
    expect(liftIn(workout, came.exerciseId)).toBeDefined();
    const read = asTheGoalsHadIt(liftedAsPlanned(day.now, workout)).entries.map(
      (entry) => entry.exerciseId,
    );
    expect(read).toContain(place.from);
    expect(read).not.toContain(came.exerciseId);
  });
});
