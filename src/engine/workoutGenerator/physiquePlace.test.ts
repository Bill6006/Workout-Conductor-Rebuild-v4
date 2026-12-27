import { describe, expect, it } from 'vitest';
import { requireExercise } from '../../catalog/exercises/catalog';
import type { TrainingRole } from '../../catalog/exercises/exerciseSchema';
import { MUSCLE_IDS, type MuscleId } from '../../catalog/muscles/muscles';
import { RULES } from '../rules/ruleTable';
import { PHYSIQUE_PRESETS } from '../volume/physique';
import type { WeeklyVolume } from '../volume/weeklyVolume';
import {
  allEntries,
  type GeneratedWorkout,
  type PlaceGiven,
  type SetPrescription,
  type WorkoutEntry,
} from '../workout/types';
import { dropPlaced } from './generate';
import { physiqueMoveLine } from './physiqueMove';
import {
  fewerPlacedOn,
  givePlaces,
  placeLines,
  pastTheSession,
  placesAsTheyStand,
  setsPlacedOn,
  withPhysiqueLines,
  type PlaceContext,
  type Refusal,
} from './physiquePlace';

/**
 * A lift's place given to the Physique Goal (docs/research/physique-delivery.md), rule by rule, on
 * days made by hand: a plan "built" here is the day with the places laid in it, so each case says
 * exactly what the day has. The plans the app builds are read in physiquePlaces.plan.test.ts, and
 * whole weeks of them in physiqueDelivery.test.ts.
 */

const setAt = (index: number): SetPrescription => ({
  index,
  kind: 'working',
  targetReps: [10, 12],
  targetRir: 2,
  targetWeight: null,
  restSeconds: 60,
});
const lift = (
  slot: number,
  exerciseId: string,
  sets: number,
  extra: Partial<WorkoutEntry> = {},
): WorkoutEntry => ({
  id: `e-${exerciseId}`,
  exerciseId,
  role: requireExercise(exerciseId).compound ? 'primary-hypertrophy' : 'isolation',
  sets: Array.from({ length: sets }, (_, index) => setAt(index)),
  restSeconds: 60,
  warmupSets: 0,
  dropSet: false,
  chosenFor: [],
  locked: false,
  pinned: false,
  slot,
  ...extra,
});
const workingOf = (entry: WorkoutEntry) =>
  entry.sets.filter((set) => set.kind === 'working').length;
const each = <T>(value: T) =>
  Object.fromEntries(MUSCLE_IDS.map((muscle) => [muscle, value])) as Record<MuscleId, T>;

/** Every muscle far past its ten sets a week, but for those named: all of them can spare a lift. */
const weekWith = (sets: Partial<Record<MuscleId, number>> = {}): WeeklyVolume => ({
  ...each({ direct: 30, indirect: 0 }),
  ...Object.fromEntries(
    Object.entries(sets).map(([muscle, direct]) => [muscle, { direct, indirect: 0 }]),
  ),
});

type Plan = GeneratedWorkout;
const planOf = (
  lifts: readonly WorkoutEntry[],
  places: PlaceGiven[] = [],
  minutes = 60,
  compromises: string[] = [],
): Plan =>
  ({
    blocks: lifts.map((entry) => ({
      id: `b-${entry.id}`,
      kind: 'straight',
      label: '',
      entries: [entry],
      rounds: 1,
      restBetweenRoundsSeconds: 0,
    })),
    duration: { estimatedMinutes: minutes, targetMinutes: 60 },
    compromises,
    ...(places.length > 0 ? { places } : {}),
  }) as unknown as Plan;

/** The lift that comes in for each muscle, where the place's slot becomes one for it. */
const COMES: Partial<Record<MuscleId, string>> = {
  'side-delts': 'lateral-raise',
  lats: 'straight-arm-pulldown',
  'upper-chest': 'incline-dumbbell-press',
};

/** The day with the places laid in it, as the generator lays them. */
function laid(day: readonly WorkoutEntry[], places: readonly PlaceGiven[], comes = COMES) {
  let lifts = [...day];
  const standing: PlaceGiven[] = [];
  for (const place of places) {
    if (place.to !== undefined) {
      lifts = lifts
        .filter((entry) => entry.slot !== place.slot)
        .map((entry) =>
          entry.slot === place.to
            ? lift(
                entry.slot!,
                entry.exerciseId,
                workingOf(entry) - (entry.carried ?? 0) + place.sets,
              )
            : entry,
        );
      standing.push(place);
    } else {
      const id = comes[place.for];
      if (!id) continue;
      lifts = lifts.map((entry) =>
        entry.slot === place.slot ? lift(place.slot, id, place.sets) : entry,
      );
      standing.push(place);
    }
  }
  return { lifts, standing };
}

type Need = Partial<Record<MuscleId, number>>;

/** The places given on a day of these lifts, and the lifts it then has with their sets. */
function given(
  day: readonly WorkoutEntry[],
  carry: Need,
  overrides: Partial<PlaceContext> = {},
  asked: readonly PlaceGiven[] = [],
) {
  let builds = 0;
  const asks: (number | undefined)[] = [];
  const build = (places: readonly PlaceGiven[]) => {
    const { lifts, standing } = laid(day, places);
    return planOf(lifts, standing);
  };
  const { build: own = build, ...rest } = overrides;
  const plan = givePlaces(
    {
      carry,
      targets: each(10),
      weeks: [weekWith()],
      keeps: () => false,
      plan: planOf(day),
      goals: planOf(day),
      build: (places, within) => {
        builds += 1;
        asks.push(within);
        return own(places, within);
      },
      exerciseOf: requireExercise,
      emphasis: PHYSIQUE_PRESETS['v-taper'],
      isolatedLately: () => true,
      isolates: () => true,
      held: () => false,
      closed: false,
      chosen: () => false,
      ownCount: () => false,
      keptFew: () => false,
      kept: () => false,
      begun: false,
      tooSoon: () => new Set(),
      ...rest,
    },
    asked,
  );
  return {
    plan,
    places: plan.places ?? [],
    lifts: Object.fromEntries(
      allEntries(plan.blocks).map((entry) => [entry.exerciseId, workingOf(entry)]),
    ),
    builds,
    asks,
  };
}

const PUSHDOWN = 'cable-triceps-pushdown';
/** An upper day with a curl and a pushdown, and nothing for the side delts. */
const upperDay = (): WorkoutEntry[] => [
  lift(0, 'barbell-bench-press', 4),
  lift(1, 'lat-pulldown', 3),
  lift(2, 'ez-bar-curl', 3),
  lift(3, PUSHDOWN, 3),
];
/** The same day with a lateral raise. */
const withRaise = (sets = 3, extra: Partial<WorkoutEntry> = {}): WorkoutEntry[] => [
  ...upperDay(),
  lift(4, 'cable-lateral-raise', sets, extra),
];
const pushdownFor = (muscle: MuscleId, sets: number, to?: number): PlaceGiven => ({
  slot: 3,
  from: PUSHDOWN,
  for: muscle,
  sets,
  ...(to === undefined ? {} : { to }),
});

describe('a lift at a set count of the lifter’s own', () => {
  const at = (id: string) => ({ ownCount: (entry: WorkoutEntry) => entry.exerciseId === id });
  const few = (id: string) => ({ ...at(id), keptFew: at(id).ownCount });

  it('gives no place: the next that may give it does', () => {
    const day = given(upperDay(), { 'side-delts': 3 }, at(PUSHDOWN));
    expect(day.lifts[PUSHDOWN]).toBe(3);
    expect(day.places.map((place) => place.from)).not.toContain(PUSHDOWN);
  });

  it('takes the sets of one where they keep adding to it, and none where they keep it at fewer', () => {
    const before = given(withRaise(), { 'side-delts': 6 });
    expect(before.lifts['cable-lateral-raise']).toBeGreaterThan(3);
    const adding = given(withRaise(), { 'side-delts': 6 }, at('cable-lateral-raise'));
    expect(adding.lifts).toEqual(before.lifts);
    const keeping = given(withRaise(), { 'side-delts': 6 }, few('cable-lateral-raise'));
    expect(keeping.lifts['cable-lateral-raise']).toBe(3);
  });
});

describe('a place given to a muscle the physique names', () => {
  it('goes to a lift for the muscle, from the lift whose muscles lose the least by it', () => {
    // The curl takes from the biceps and the forearms, the pushdown from the triceps alone.
    const day = given(upperDay(), { 'side-delts': 3 });
    expect(day.places).toEqual([pushdownFor('side-delts', 3)]);
    expect(day.lifts).toEqual({
      'barbell-bench-press': 4,
      'lat-pulldown': 3,
      'ez-bar-curl': 3,
      'lateral-raise': 3,
    });
  });

  it('goes to the day’s own lift for the muscle, which takes two sets more, and stays empty', () => {
    const day = given(withRaise(), { 'side-delts': 5 });
    expect(day.places).toEqual([pushdownFor('side-delts', 2, 4)]);
    expect(day.lifts).toEqual({
      'barbell-bench-press': 4,
      'lat-pulldown': 3,
      'ez-bar-curl': 3,
      'cable-lateral-raise': 5,
    });
  });

  it('brings the most growth first: the muscle furthest under its target', () => {
    const weeks = [weekWith({ 'side-delts': 8, lats: 2 })];
    const day = given(
      upperDay()
        .slice(0, 1)
        .concat(lift(3, PUSHDOWN, 3)),
      {
        'side-delts': 3,
        lats: 3,
      },
      { weeks },
    );
    expect(day.places).toEqual([pushdownFor('lats', 3)]);
  });

  it('reads what a set is worth on the usual week, not on the last one', () => {
    // The lats trained last week and little before it; the side delts the other way round.
    const last = weekWith({ 'side-delts': 0, lats: 9 });
    const before = weekWith({ 'side-delts': 9, lats: 0 });
    const day = [lift(0, 'barbell-bench-press', 4), lift(3, PUSHDOWN, 3)];
    const gets = (weeks: WeeklyVolume[]) =>
      given(day, { 'side-delts': 3, lats: 3 }, { weeks }).places[0]!.for;
    expect(gets([last])).toBe('side-delts');
    expect(gets([last, before, before])).toBe('lats');
  });

  it('asks for what the muscle is owed: no more sets than that, nor than the lift had', () => {
    const sets = (owed: number, pushdown = 3) =>
      given([lift(0, 'barbell-bench-press', 4), lift(3, PUSHDOWN, pushdown)], {
        'side-delts': owed,
      }).places.map((place) => place.sets);
    expect(sets(6)).toEqual([3]);
    expect(sets(2.5)).toEqual([3]);
    expect(sets(2)).toEqual([2]);
    expect(sets(2, 4)).toEqual([2]);
    // Under two, a lift of its own is not worth its warm-up; and two for five are too few, so no
    // day is built with them.
    expect(sets(1.5)).toEqual([]);
    const five = [lift(0, 'barbell-bench-press', 4), lift(3, PUSHDOWN, 5)];
    expect(given(five, { 'side-delts': 2 })).toMatchObject({ places: [], builds: 0 });
    // Nor does the day's own lift take more than the one that gave had.
    const single = withRaise().map((entry) => (entry.slot === 3 ? lift(3, PUSHDOWN, 1) : entry));
    expect(given(single, { 'side-delts': 5 }).places).toEqual([pushdownFor('side-delts', 1, 4)]);
  });

  it('counts the sets still owed alone: one owed is too few for the pushdown’s three', () => {
    // Taken at two sets more, the raise would have one the week does not ask for.
    const one = { 'side-delts': 4 };
    expect(given(withRaise(), one)).toMatchObject({ places: [], builds: 0 });
    const lighter = withRaise().map((entry) => (entry.slot === 3 ? lift(3, PUSHDOWN, 2) : entry));
    expect(given(lighter, one).places).toHaveLength(1);
    expect(given(withRaise(), { 'side-delts': 4.5 }).places).toHaveLength(1);
  });

  it('is none where the week owes no named muscle a set, or it is held today', () => {
    expect(given(upperDay(), { 'side-delts': 0.5 }).builds).toBe(0);
    expect(given(upperDay(), { 'rear-delts': 4 }).builds).toBe(0);
    expect(given(upperDay(), {}).builds).toBe(0);
    // Today's own work counts: three sets of the four are on the raise already.
    expect(given(withRaise(), { 'side-delts': 3.5 }).builds).toBe(0);
    // Half a set owed is no set at all, were the lift to go one of a single set.
    const single = withRaise().map((entry) => (entry.slot === 3 ? lift(3, PUSHDOWN, 1) : entry));
    expect(given(single, { 'side-delts': 3.5 }).builds).toBe(0);
    expect(given(single, { 'side-delts': 4 }).places).toHaveLength(1);
    const held = (muscle: MuscleId) => muscle === 'side-delts';
    expect(given(upperDay(), { 'side-delts': 4 }, { held }).builds).toBe(0);
  });

  it('gives two at most a session', () => {
    const day = [...upperDay(), lift(5, 'dumbbell-shrug', 3)];
    const owed = { 'side-delts': 3, lats: 6, 'upper-chest': 3 };
    expect(RULES.physiquePlaces.value).toBe(2);
    expect(given(day, owed).places).toHaveLength(2);
  });

  it('never leaves out for one muscle the lift another place is on', () => {
    // The raise that took the pushdown's sets is not given away next, though its muscle is past ten.
    const day = given(
      withRaise().filter((entry) => entry.slot !== 2),
      { 'side-delts': 5, lats: 7 },
    );
    expect(day.places).toEqual([pushdownFor('side-delts', 2, 4)]);
    expect(day.lifts['cable-lateral-raise']).toBe(5);
    // Nor with fewer sets, which two more of the pulldown would make up for.
    const fewer = given(
      withRaise(2).filter((entry) => entry.slot !== 2),
      { 'side-delts': 5, lats: 7 },
    );
    expect(fewer.places).toEqual([pushdownFor('side-delts', 2, 4)]);
    expect(fewer.lifts['cable-lateral-raise']).toBe(4);
    // Nor the lift that came in.
    const came = given(
      upperDay().filter((entry) => entry.slot !== 2),
      { 'side-delts': 4, lats: 7 },
    );
    expect(came.places).toEqual([pushdownFor('side-delts', 3)]);
    expect(came.lifts['lateral-raise']).toBe(3);
  });
});

describe('the lift that gives its place', () => {
  const owed = { 'side-delts': 3 };
  const only = (entry: WorkoutEntry) => [lift(0, 'barbell-bench-press', 4), entry];

  it('is one every muscle of which keeps its own week without it', () => {
    // The triceps have five sets and four today from the bench press: nine of ten without the
    // pushdown, so the curl gives its place instead.
    const short = { weeks: [weekWith({ triceps: 5 })] };
    expect(given(upperDay(), owed, short).places.map((place) => place.from)).toEqual([
      'ez-bar-curl',
    ]);
    // With the forearms short as well, whom the curl works at half, none does.
    const both = { weeks: [weekWith({ triceps: 5, forearms: 9 })] };
    expect(given(upperDay(), owed, both)).toMatchObject({ places: [], builds: 0 });
  });

  it('is none that works a muscle kept whole: a leg, the core, the coach focus', () => {
    const keeps = (muscle: MuscleId) => muscle === 'triceps' || muscle === 'forearms';
    expect(given(upperDay(), owed, { keeps })).toMatchObject({ places: [], builds: 0 });
  });

  it('is an isolation lift the plan picked itself', () => {
    expect(given(only(lift(3, PUSHDOWN, 3)), owed).places).toHaveLength(1);
    const none: [string, WorkoutEntry][] = [
      ['a compound lift', lift(3, 'close-grip-bench-press', 3, { role: 'isolation' })],
      ['a lift of another role', lift(3, PUSHDOWN, 3, { role: 'secondary-hypertrophy' })],
      ['a locked lift', lift(3, PUSHDOWN, 3, { locked: true })],
      ['a pinned lift', lift(3, PUSHDOWN, 3, { pinned: true })],
      ['one set by hand', lift(3, PUSHDOWN, 3, { manual: { sets: true } as never })],
      ['the lift to push', lift(3, PUSHDOWN, 3, { push: 'focus' as never })],
      ['one outside the layout', lift(3, PUSHDOWN, 3, { slot: undefined })],
    ];
    for (const [name, entry] of none) {
      expect(given(only(entry), owed), name).toMatchObject({ places: [], builds: 0 });
    }
  });

  it('is none the lifter chose: a favourite, or a kept swap’s', () => {
    const chosen = (entry: WorkoutEntry) => entry.exerciseId === PUSHDOWN;
    expect(given(upperDay(), owed, { chosen }).places.map((place) => place.from)).toEqual([
      'ez-bar-curl',
    ]);
  });

  it('is the last of a muscle’s isolation lifts, and one of them alone', () => {
    const two = [
      lift(0, 'barbell-bench-press', 4),
      lift(2, 'skull-crusher', 3),
      lift(3, PUSHDOWN, 3),
    ];
    expect(given(two, owed).places.map((place) => place.from)).toEqual([PUSHDOWN]);
    // Owed three more, the side delts do not get the skull crusher's place as well.
    expect(given(two, { 'side-delts': 6 }).places.map((place) => place.from)).toEqual([PUSHDOWN]);
  });

  it('leaves its muscles an isolation lift in the week', () => {
    const notLately = (...muscles: MuscleId[]) => ({
      isolatedLately: (muscle: MuscleId) => !muscles.includes(muscle),
    });
    // The triceps' last lift of their own in seven days: the biceps' goes.
    expect(given(upperDay(), owed, notLately('triceps')).places.map((place) => place.from)).toEqual(
      ['ez-bar-curl'],
    );
    expect(given(upperDay(), owed, notLately('triceps', 'biceps')).places).toEqual([]);
    // Another one today will do.
    const two = [lift(2, 'skull-crusher', 3), lift(3, PUSHDOWN, 3)];
    expect(given(two, owed, notLately('triceps')).places).toEqual([pushdownFor('side-delts', 3)]);
  });
});

describe('the lift that takes the sets', () => {
  const noneComes = { isolates: () => false };
  const into = (day: WorkoutEntry[], owed: Need, overrides: Partial<PlaceContext> = {}) =>
    given(day, owed, overrides).places.map((place) => place.to);

  it('is an isolation lift before a compound one, and never the main strength lift if it can be', () => {
    const lats = [
      lift(0, 'pull-up', 3, { role: 'primary-strength' as TrainingRole }),
      lift(1, 'lat-pulldown', 3),
      lift(3, PUSHDOWN, 3),
    ];
    expect(into(lats, { lats: 8 })).toEqual([1]);
    expect(into([...lats, lift(4, 'straight-arm-pulldown', 3)], { lats: 11 })).toEqual([4]);
  });

  it('is the one with the fewest sets', () => {
    const day = [
      lift(3, PUSHDOWN, 3),
      lift(4, 'cable-lateral-raise', 4),
      lift(5, 'band-lateral-raise', 3),
    ];
    expect(into(day, { 'side-delts': 9 })).toEqual([5]);
  });

  it('is none the lifter or the plan holds at its sets, nor one that works a muscle held today', () => {
    expect(into(withRaise(), { 'side-delts': 5 }, noneComes)).toEqual([4]);
    const holding: Partial<WorkoutEntry>[] = [
      { locked: true },
      { pinned: true },
      { manual: { sets: true } as never },
      { push: 'focus' as never },
      { dropSet: true },
    ];
    for (const extra of holding) {
      expect(
        into(withRaise(3, extra), { 'side-delts': 5 }, noneComes),
        JSON.stringify(extra),
      ).toEqual([]);
    }
    const day = [lift(1, 'lat-pulldown', 3), lift(3, PUSHDOWN, 3)];
    const held = (muscle: MuscleId) => muscle === 'upper-back';
    expect(into(day, { lats: 5 }, noneComes)).toEqual([1]);
    expect(into(day, { lats: 5 }, { ...noneComes, held })).toEqual([]);
  });

  it('takes two over its own at most, those the week’s need gave it among them', () => {
    const day = (sets: number, pushdown: number) => [
      lift(0, 'barbell-bench-press', 4),
      lift(3, PUSHDOWN, pushdown),
      lift(4, 'cable-lateral-raise', sets, { carried: 1 }),
    ];
    // Two of its own and one the need gave: the place brings it one more, four in all.
    const two = given(day(3, 2), { 'side-delts': 5 }, noneComes);
    expect(two.places).toEqual([pushdownFor('side-delts', 2, 4)]);
    expect(two.lifts['cable-lateral-raise']).toBe(4);
    // One set more for the pushdown's three is too few: not a day is built for it.
    const three = given(day(3, 3), { 'side-delts': 5 }, noneComes);
    expect(three).toMatchObject({ places: [], builds: 0 });
  });

  it('is taken to five sets at most: a second lift comes in where it has no room for two', () => {
    const day = given(withRaise(4), { 'side-delts': 7 });
    expect(day.places).toEqual([pushdownFor('side-delts', 3)]);
    expect(day.lifts).toMatchObject({ 'cable-lateral-raise': 4, 'lateral-raise': 3 });
    // None comes for a muscle with no isolation lift in the catalog, the upper chest.
    expect(given(withRaise(4), { 'side-delts': 7 }, noneComes).places).toEqual([]);
  });

  it('takes the sets of one place: the next goes to a lift of its own', () => {
    const day = [
      lift(2, 'ez-bar-curl', 2),
      lift(3, PUSHDOWN, 2),
      lift(4, 'cable-lateral-raise', 2),
    ];
    const places = given(day, { 'side-delts': 7 }).places;
    expect(places).toEqual([
      pushdownFor('side-delts', 2, 4),
      { slot: 2, from: 'ez-bar-curl', for: 'side-delts', sets: 2 },
    ]);
    // Where none comes in, the curl stays: a set of its two more would be the raise's third.
    expect(given(day, { 'side-delts': 7 }, noneComes).places).toEqual([
      pushdownFor('side-delts', 2, 4),
    ]);
  });
});

describe('the finished day, read before a place is given', () => {
  const owed = { 'side-delts': 3 };
  const pushdownOnly = () => [
    lift(0, 'barbell-bench-press', 4),
    lift(1, 'lat-pulldown', 3),
    lift(3, PUSHDOWN, 3),
    lift(5, 'cable-fly', 3),
  ];
  /** The day as built, with something else changed where a place is given. */
  const but = (
    change: (lifts: WorkoutEntry[]) => WorkoutEntry[],
    day = pushdownOnly(),
  ): Partial<PlaceContext> => ({
    chosen: (entry) => entry.exerciseId === 'cable-fly',
    build: (places) => {
      const { lifts, standing } = laid(day, places);
      return planOf(change(lifts), standing);
    },
  });
  const shorter =
    (exerciseId: string, by = 1) =>
    (lifts: WorkoutEntry[]) =>
      lifts.map((entry) =>
        entry.exerciseId === exerciseId
          ? lift(entry.slot!, exerciseId, workingOf(entry) - by)
          : entry,
      );
  const placesOf = (overrides: Partial<PlaceContext>, day = pushdownOnly()) =>
    given(day, owed, overrides).places;

  it('has every other lift', () => {
    expect(placesOf(but((lifts) => lifts))).toHaveLength(1);
    const without = (lifts: WorkoutEntry[]) =>
      lifts.filter((entry) => entry.exerciseId !== 'cable-fly');
    expect(placesOf(but(without))).toEqual([]);
  });

  it('has every compound lift at its own sets, the week’s more apart', () => {
    expect(placesOf(but(shorter('barbell-bench-press')))).toEqual([]);
    // An isolation lift may give a set the week can spare, and so may a set the need had carried.
    expect(placesOf(but(shorter('cable-fly')))).toHaveLength(1);
    const day = pushdownOnly().map((entry) =>
      entry.slot === 0 ? { ...entry, carried: 1 } : entry,
    );
    expect(placesOf({ ...but(shorter('barbell-bench-press'), day) }, day)).toHaveLength(1);
  });

  it('takes from no muscle short of its week, whatever else the change did', () => {
    // The fly loses a set to the new lift's minutes, and the chest is short.
    const weeks = [weekWith({ chest: 3 })];
    expect(placesOf({ ...but(shorter('cable-fly')), weeks })).toEqual([]);
    expect(placesOf({ ...but((lifts) => lifts), weeks })).toHaveLength(1);
  });

  it('takes no longer than the day did, or than the length the lifter chose', () => {
    const lasting = (before: number, after: number) => {
      const day = pushdownOnly();
      const result = given(day, owed, {
        chosen: (entry) => entry.exerciseId === 'cable-fly',
        plan: planOf(day, [], before),
        build: (places) => {
          const { lifts, standing } = laid(day, places);
          return planOf(lifts, standing, after);
        },
      });
      return { given: result.places.length, asked: result.asks[0] };
    };
    expect(lasting(58, 60)).toEqual({ given: 1, asked: 60 });
    expect(lasting(58, 61)).toEqual({ given: 0, asked: 60 });
    // Already over its length, it may stay there and go no further.
    expect(lasting(63, 63)).toEqual({ given: 1, asked: 63 });
    expect(lasting(63, 64)).toEqual({ given: 0, asked: 63 });
  });

  it('brings no new compromise', () => {
    const saying = (before: string[], after: string[]) => {
      const day = pushdownOnly();
      return placesOf(
        {
          chosen: (entry) => entry.exerciseId === 'cable-fly',
          plan: planOf(day, [], 60, before),
          build: (places) => {
            const { lifts, standing } = laid(day, places);
            return planOf(lifts, standing, 60, after);
          },
        },
        day,
      ).length;
    };
    expect(saying([], ['Runs over.'])).toBe(0);
    expect(saying(['Runs over.'], ['Runs over.'])).toBe(1);
  });

  it('gives the muscle at least half the sets given up', () => {
    // The time fit left the new lift one set of the pushdown's three.
    expect(placesOf(but(shorter('lateral-raise', 2)))).toEqual([]);
    expect(placesOf(but(shorter('lateral-raise', 1)))).toHaveLength(1);
  });

  it('takes no muscle past the most one session holds', () => {
    const most = RULES.carryMuscleSets.value;
    expect(most).toBe(11);
    const day = (pulldowns: number) => [
      lift(0, 'pull-up', 5),
      lift(1, 'lat-pulldown', pulldowns),
      lift(3, PUSHDOWN, 3),
    ];
    const lats = (pulldowns: number, need: number) => given(day(pulldowns), { lats: need }).lifts;
    // Five and five, and the pushdown's place would make it thirteen, or twelve.
    expect(lats(5, 13)).toEqual({ 'pull-up': 5, 'lat-pulldown': 5, [PUSHDOWN]: 3 });
    expect(lats(4, 11)).toEqual({ 'pull-up': 5, 'lat-pulldown': 4, 'straight-arm-pulldown': 2 });
    // One the day has past it already is no reason against a place for another.
    const past = given(
      [...day(5), lift(5, 'straight-arm-pulldown', 3)],
      { 'side-delts': 3 },
      { chosen: (entry) => entry.exerciseId === 'straight-arm-pulldown' },
    );
    expect(past.places).toEqual([pushdownFor('side-delts', 3)]);
  });

  const soon = (before: string[], after: string[]) => ({
    ...but((lifts) => lifts),
    tooSoon: (plan: Plan) => new Set(plan.places ? after : before),
  });
  it('works nothing too soon that the day did not already', () => {
    expect(placesOf(soon([], ['1:side-delts']))).toEqual([]);
    expect(placesOf(soon(['0:chest'], ['0:chest']))).toHaveLength(1);
    expect(placesOf(soon(['0:chest'], []))).toHaveLength(1);
  });

  it('tells what stopped each change it built, and for which muscle', () => {
    const told = (overrides: Partial<PlaceContext>, day = pushdownOnly(), need: Need = owed) => {
      const refused: [Refusal, MuscleId][] = [];
      given(day, need, {
        ...overrides,
        refused: (why, { for: muscle }) => refused.push([why, muscle]),
      });
      return [...new Set(refused.map((one) => one.join(' ')))];
    };
    expect(told(but((lifts) => lifts))).toEqual([]);
    const noLift = (places: readonly PlaceGiven[]) => {
      const { lifts, standing } = laid(pushdownOnly(), places, {});
      return planOf(lifts, standing);
    };
    expect(told({ build: noLift })).toEqual(['lift side-delts']);
    expect(told(but(shorter('barbell-bench-press')))).toEqual(['time side-delts']);
    const weeks = [weekWith({ chest: 3 })];
    expect(told({ ...but(shorter('cable-fly')), weeks })).toEqual(['short side-delts']);
    const pulls = [lift(0, 'pull-up', 5), lift(1, 'lat-pulldown', 5), lift(3, PUSHDOWN, 3)];
    expect(told({}, pulls, { lats: 13 })).toContain('full lats');
    expect(told(soon([], ['1:side-delts']))).toEqual(['soon side-delts']);
  });
});

describe('how far it looks', () => {
  const day = () => [...upperDay(), lift(5, 'dumbbell-shrug', 3)];
  const owed = { 'side-delts': 3, lats: 6, 'upper-chest': 3 };

  it('builds and reads twelve plans at most for a place', () => {
    expect(RULES.physiquePlaceTries.value).toBe(12);
    const never = (places: readonly PlaceGiven[]) => {
      const { lifts, standing } = laid(day(), places);
      return planOf(lifts, standing, 99);
    };
    expect(given(day(), owed, { build: never })).toMatchObject({ places: [], builds: 12 });
  });

  it('asks once for a muscle no lift can come in for', () => {
    const nothing = (places: readonly PlaceGiven[]) => {
      const { lifts, standing } = laid(day(), places, { 'upper-chest': 'incline-dumbbell-press' });
      return planOf(lifts, standing);
    };
    // The side delts twice, never: the upper chest's place and then another are found regardless.
    const result = given(day(), { 'side-delts': 3, 'upper-chest': 3 }, { build: nothing });
    expect(result.places.map((place) => place.for)).toEqual(['upper-chest']);
    expect(result.builds).toBeLessThanOrEqual(3);
  });
});

describe('a plan’s own places, asked for when it is built again', () => {
  const asked = [pushdownFor('side-delts', 3)];
  const owed = { 'side-delts': 3 };

  it('are given again only where the week can still spare them, on a day made easier too', () => {
    const short = { weeks: [weekWith({ triceps: 0, biceps: 0 })] };
    expect(given(upperDay(), owed, {}, asked).places).toEqual(asked);
    expect(given(upperDay(), owed, short, asked).places).toEqual([]);
    expect(given(upperDay(), owed, { ...short, closed: true }, asked).places).toEqual([]);
  });

  it('stay on a day that asks for less, which gives none of its own', () => {
    const closed = { closed: true };
    expect(given(upperDay(), owed, closed)).toMatchObject({ places: [], builds: 0 });
    expect(given(upperDay(), owed, closed, asked).places).toEqual(asked);
  });

  it('go where they no longer hold: another lift there, one now kept, or nothing owed', () => {
    const closed = { closed: true };
    const other = upperDay().map((entry) =>
      entry.slot === 3 ? lift(3, 'skull-crusher', 3) : entry,
    );
    expect(given(other, owed, closed, asked).places).toEqual([]);
    const pinned = upperDay().map((entry) =>
      entry.slot === 3 ? { ...entry, pinned: true } : entry,
    );
    expect(given(pinned, owed, closed, asked).places).toEqual([]);
    expect(given(upperDay(), { 'side-delts': 0.5 }, closed, asked).places).toEqual([]);
    expect(given(upperDay().slice(0, 3), owed, closed, asked).places).toEqual([]);
  });

  it('stay where the lifter keeps their lift, with nothing more to gain', () => {
    // The raise pinned with the pushdown's two sets on it: the day has them with the place or without.
    const pinned = withRaise(5, { locked: true, pinned: true });
    const taken = [pushdownFor('side-delts', 2, 4)];
    const asIs: PlaceContext['build'] = (places) =>
      planOf(places.length > 0 ? pinned.filter(({ slot }) => slot !== 3) : pinned, [...places]);
    const kept: PlaceContext['kept'] = ({ slot }) => slot === 4;
    const none = { 'side-delts': 0.5 };
    expect(given(pinned, none, { build: asIs }, taken).places).toEqual([]);
    const stays = given(pinned, none, { build: asIs, kept }, taken);
    expect(stays.places).toEqual(taken);
    expect(stays.lifts).toMatchObject({ 'cable-lateral-raise': 5 });
    expect(stays.lifts).not.toHaveProperty(PUSHDOWN);
    // Within the day's own minutes.
    expect(stays.asks).toEqual([60]);
    // Unless a muscle goes short for it.
    const short = { build: asIs, kept, weeks: [weekWith({ triceps: 5 })] };
    expect(given(pinned, none, short, taken).places).toEqual([]);
  });

  describe('where the lifter keeps their lift, or the workout is begun', () => {
    const taken = [pushdownFor('side-delts', 2, 4)];
    const pinned = withRaise(5, { locked: true, pinned: true });
    const kept: PlaceContext['kept'] = ({ slot }) => slot === 4;
    const none = { 'side-delts': 0.5 };
    // The goals' own plan of a shorter day: the raise at its three, the pushdown in its place.
    const goals = planOf(withRaise());
    /** The day built with so many of them on the raise: with both, the curl loses one for time. */
    const build: PlaceContext['build'] = (places) => {
      const sets = places[0]?.sets ?? 0;
      return planOf(
        [
          ...upperDay().slice(0, 2),
          lift(2, 'ez-bar-curl', sets > 1 ? 2 : 3),
          ...(sets > 0 ? [] : [lift(3, PUSHDOWN, 3)]),
          lift(4, 'cable-lateral-raise', 3 + sets, { locked: true, pinned: true }),
        ],
        [...places],
      );
    };

    it('stay with as many of their sets as leave every muscle its week', () => {
      // "Physique emphasis should never result in neglecting other muscles": kept whole through a
      // shorter day, a raise had them while the biceps, the lats and the legs lost theirs.
      const left = (weeks: WeeklyVolume) =>
        given(pinned, none, { build, kept, goals, weeks: [weeks] }, taken).places;
      expect(left(weekWith())).toEqual(taken);
      expect(left(weekWith({ biceps: 5 }))).toEqual([pushdownFor('side-delts', 1, 4)]);
      expect(left(weekWith({ biceps: 5, triceps: 5 }))).toEqual([]);
      // A lift that came in goes before it is left with a single set.
      const came = [{ ...pushdownFor('side-delts', 2), slot: 3 }];
      const comes = (biceps: number) => {
        const at: PlaceContext['build'] = (places) => {
          const sets = places[0]?.sets ?? 0;
          const curl = lift(2, 'ez-bar-curl', sets > 1 ? 2 : 3);
          const its = sets > 0 ? lift(3, 'cable-lateral-raise', sets) : lift(3, PUSHDOWN, 3);
          return planOf([...upperDay().slice(0, 2), curl, its], [...places]);
        };
        const weeks = [weekWith({ biceps })];
        return given(upperDay(), none, { build: at, goals, begun: true, weeks }, came).places;
      };
      expect(comes(12)).toEqual(came);
      expect(comes(5)).toEqual([]);
      // Begun, a lift of the plan's own is held to it the same.
      const begun = { build, goals, begun: true };
      const raise = withRaise(5);
      expect(
        given(raise, none, { ...begun, weeks: [weekWith({ biceps: 5 })] }, taken).places,
      ).toEqual([pushdownFor('side-delts', 1, 4)]);
    });

    it('are read beside the goals’ own plan, not the day without them', () => {
      // Without its place the day has room for a shrug's fourth set, which the goals give no one.
      const shrugs = (sets: number) => lift(5, 'barbell-shrug', sets);
      const day = [...pinned, shrugs(4)];
      const with4: PlaceContext['build'] = (places) =>
        planOf(
          [...pinned.filter(({ slot }) => slot !== 3), shrugs(places.length > 0 ? 3 : 4)],
          [...places],
        );
      const left = (theirs: number) =>
        given(
          day,
          none,
          {
            build: with4,
            kept,
            goals: planOf([...withRaise(), shrugs(theirs)]),
            weeks: [weekWith({ traps: 4 })],
          },
          taken,
        ).places;
      expect(left(3)).toEqual(taken);
      expect(left(4)).toEqual([]);
    });

    it('... nor held to what the day goes short of without them, each muscle by itself', () => {
      // The days before had left an incline press two sets fewer than the goals' own plan gives it, and a
      // raise that had come in went home for them, on a workout just begun.
      const day = (shrugs: number, curls = 3) => [
        ...pinned.map((entry) => (entry.slot === 2 ? lift(2, 'ez-bar-curl', curls) : entry)),
        lift(5, 'barbell-shrug', shrugs),
      ];
      const left = (without: WorkoutEntry[], withIt: WorkoutEntry[]) =>
        given(
          without,
          none,
          {
            build: (places) =>
              places.length > 0
                ? planOf(
                    withIt.filter(({ slot }) => slot !== 3),
                    [...places],
                  )
                : planOf(without),
            kept,
            goals: planOf([...withRaise(), lift(5, 'barbell-shrug', 5)]),
            weeks: [weekWith({ traps: 4, biceps: 5 })],
          },
          taken,
        ).places;
      expect(left(day(4), day(4))).toEqual(taken);
      expect(left(day(4), day(3))).toEqual([]);
      // The biceps' set is one the day had without them, whatever the traps have back.
      expect(left(day(4), day(5, 2))).toEqual([]);
    });

    it('take no more than the length the lifter has', () => {
      const long: PlaceContext['build'] = (places) => ({
        ...build(places),
        duration: { estimatedMinutes: places.length > 0 ? 61 : 60, targetMinutes: 60 } as never,
      });
      expect(given(pinned, none, { build: long, kept, goals }, taken).places).toEqual([]);
    });

    it('come with no new one once the workout is begun', () => {
      const owed = { 'side-delts': 3 };
      expect(given(upperDay(), owed).places).toHaveLength(1);
      expect(given(upperDay(), owed, { begun: true })).toMatchObject({ places: [], builds: 0 });
    });
  });

  it('... and so does the place of one that came in, its lift swapped for another by hand too', () => {
    const came = [
      ...upperDay().slice(0, 3),
      lift(3, 'cable-lateral-raise', 3, { locked: true, replacedFrom: 'lateral-raise' }),
    ];
    const asked = [pushdownFor('side-delts', 3)];
    const asIs: PlaceContext['build'] = (places) => planOf(came, [...places]);
    const kept: PlaceContext['kept'] = ({ slot }) => slot === 3;
    expect(given(came, {}, { build: asIs, kept }, asked).places).toEqual(asked);
    expect(given(came, {}, { build: asIs }, asked).places).toEqual([]);
  });

  it('... but not one swapped for a lift of another muscle, which leaves the day its two', () => {
    const day = [
      ...upperDay().slice(0, 3),
      lift(3, 'cable-fly', 3, { locked: true, replacedFrom: 'cable-lateral-raise' }),
      lift(4, 'skull-crusher', 3),
    ];
    const stands: PlaceContext['build'] = (places) => {
      const { lifts, standing } = laid(
        day,
        places.filter(({ slot }) => slot !== 3),
      );
      return planOf(lifts, standing);
    };
    const kept: PlaceContext['kept'] = ({ slot }) => slot === 3;
    const need = { 'side-delts': 3, lats: 6 };
    const after = given(day, need, { build: stands, kept }, [pushdownFor('side-delts', 3)]);
    expect(after.places.map(({ slot }) => slot).sort()).toEqual([2, 4]);
  });

  it('... with no more than a session holds, whatever the plan without it has', () => {
    // Harder, a pulldown in front kept its sets: twelve for the lats already, the goals' own nine.
    const lats = (pulldowns: number, last: WorkoutEntry[]) => [
      lift(0, 'pull-up', 5),
      lift(1, 'lat-pulldown', pulldowns),
      ...last,
    ];
    const build: PlaceContext['build'] = (places) =>
      planOf(lats(4, [lift(3, 'straight-arm-pulldown', places[0]!.sets)]), [...places]);
    const asked: PlaceGiven[] = [{ slot: 3, from: PUSHDOWN, for: 'lats', sets: 3 }];
    const kept: PlaceContext['kept'] = ({ slot }) => slot === 3;
    const goals = planOf(lats(4, [lift(3, PUSHDOWN, 3)]));
    const plan = planOf(lats(7, [lift(3, PUSHDOWN, 3)]));
    const after = given([], {}, { build, kept, goals, plan }, asked);
    expect(after.places).toEqual([{ ...asked[0], sets: 2 }]);
  });

  it('leave room for others, two in all', () => {
    const more = given(upperDay(), { 'side-delts': 3, lats: 6 }, {}, asked);
    expect(more.places).toHaveLength(2);
    expect(more.places[0]).toEqual(asked[0]);
    const three: PlaceGiven[] = [
      ...asked,
      { slot: 2, from: 'ez-bar-curl', for: 'lats', sets: 3 },
      { slot: 5, from: 'dumbbell-shrug', for: 'upper-chest', sets: 3 },
    ];
    const day = [...upperDay(), lift(5, 'dumbbell-shrug', 3)];
    const need = { 'side-delts': 3, lats: 6, 'upper-chest': 3 };
    expect(given(day, need, { closed: true }, three).places).toEqual(three.slice(0, 2));
  });
});

describe('the sets places gave a lift, once it holds fewer', () => {
  const place = (slot: number, from: string, to: number, sets: number) =>
    ({ slot, from, for: 'side-delts' as const, to, sets }) as const;

  it('leave the place given last first, and no other lift’s', () => {
    const places = [
      place(5, 'cable-triceps-pushdown', 2, 2),
      place(6, 'dumbbell-curl', 2, 1),
      place(7, 'cable-fly', 3, 2),
    ];
    expect(setsPlacedOn(places, 2)).toBe(3);
    const left = fewerPlacedOn(places, 2, 2);
    expect(left).toEqual([{ ...places[0], sets: 1 }, { ...places[1], sets: 0 }, places[2]]);
    expect(setsPlacedOn(left, 2)).toBe(1);
    expect(fewerPlacedOn(places, 4, 2)).toEqual(places);
    expect(fewerPlacedOn(undefined, 2, 1)).toBeUndefined();
  });
});

describe('the sets a place gave a lift, taken off it again', () => {
  // Five sets, the last of them the week's need's.
  const left = (extra: Partial<WorkoutEntry>, most: number, done: readonly number[] = []) => {
    const raise = lift(4, 'lateral-raise', 5, { carried: 1, ...extra });
    dropPlaced(raise, (_, index) => done.includes(index), most);
    return raise.sets.map(({ index }) => index);
  };

  it('are the last still to do, the week’s own and one set always left', () => {
    expect(left({}, 2)).toEqual([0, 1, 4]);
    expect(left({}, 9)).toEqual([0, 4]);
    expect(left({}, 2, [0, 1, 2])).toEqual([0, 1, 2, 4]);
    expect(left({}, 0)).toEqual([0, 1, 2, 3, 4]);
    expect(left({}, -1)).toEqual([0, 1, 2, 3, 4]);
  });

  it('are none of a count the lifter set by hand, nor of a lift stopped', () => {
    expect(left({ manual: { sets: true } }, 2)).toEqual([0, 1, 2, 3, 4]);
    expect(left({ stopped: { owed: 2 } }, 2)).toEqual([0, 1, 2, 3, 4]);
    expect(left({ manual: { reps: true } }, 2)).toEqual([0, 1, 4]);
  });
});

describe('the places of a day built again', () => {
  const cameIn = (sets: number): PlaceGiven => ({
    slot: 6,
    from: 'cable-triceps-pushdown',
    for: 'side-delts',
    sets,
  });
  const onto = (to: number, sets: number): PlaceGiven => ({
    slot: 5,
    from: 'dumbbell-curl',
    for: 'side-delts',
    to,
    sets,
  });

  it('have the sets the lift that came in has by now, up to those one may take', () => {
    expect(placesAsTheyStand([cameIn(2)], [lift(6, 'lateral-raise', 4)])).toEqual([cameIn(4)]);
    expect(placesAsTheyStand([cameIn(3)], [lift(6, 'lateral-raise', 1)])).toEqual([cameIn(1)]);
    // A stored place has five at most: one that says more leaves the whole workout unread.
    expect(placesAsTheyStand([cameIn(2)], [lift(6, 'lateral-raise', 7)])).toEqual([cameIn(5)]);
  });

  it('are as they were where no lift stands there, or the day’s own lift took the sets', () => {
    expect(placesAsTheyStand([cameIn(2)], [lift(4, 'lateral-raise', 4)])).toEqual([cameIn(2)]);
    expect(placesAsTheyStand([cameIn(2)], [lift(6, 'lateral-raise', 0)])).toEqual([cameIn(2)]);
    const day = [lift(5, 'dumbbell-curl', 4), lift(4, 'lateral-raise', 5)];
    expect(placesAsTheyStand([onto(4, 2)], day)).toEqual([onto(4, 2)]);
  });

  it('leave out what another place gave the lift that came in', () => {
    // Counted twice, a raise that came in with three and took two more was asked for again as five and
    // two, and the cable fly beside it went without the week's set.
    const day = [lift(6, 'lateral-raise', 5)];
    expect(placesAsTheyStand([cameIn(3), onto(6, 2)], day)).toEqual([cameIn(3), onto(6, 2)]);
  });
});

describe('the most direct sets a session gives a muscle', () => {
  const past = (before: WorkoutEntry[], after: WorkoutEntry[]) =>
    pastTheSession(planOf(before), planOf(after), requireExercise);

  it('is eleven, and what a day has past it is counted', () => {
    expect(past([], [lift(0, 'pull-up', 6), lift(1, 'lat-pulldown', 5)])).toBe(0);
    // Both work the lats and the upper back directly: two sets past eleven for each.
    expect(past([], [lift(0, 'pull-up', 8), lift(1, 'lat-pulldown', 5)])).toBe(4);
  });

  it('... but for what the day had before the change', () => {
    const day = [lift(0, 'pull-up', 8), lift(1, 'lat-pulldown', 5)];
    expect(past(day, day)).toBe(0);
    expect(past([lift(0, 'pull-up', 8), lift(1, 'lat-pulldown', 4)], day)).toBe(2);
  });
});

describe('what "Why this workout" says of a place', () => {
  it('says nothing of one whose lift this copy of the app does not know, and has no such place', () => {
    const strange = { ...pushdownFor('side-delts', 3), from: 'a-lift-of-another-copy' };
    expect(says([strange], [raise])).toEqual([]);
    expect(placesAsTheyStand([strange], [raise])).toEqual([]);
  });

  const says = (places: PlaceGiven[], day: WorkoutEntry[]) =>
    placeLines(places, planOf(day).blocks, requireExercise);
  const raise = lift(3, 'lateral-raise', 3);

  it('names the lift that came in, the one it follows, and why the week could spare it', () => {
    expect(says([pushdownFor('side-delts', 3)], [raise])).toEqual([
      'Lateral Raise in place of Cable Triceps Pushdown: your physique goal asks the week for more side delts, and it already has the triceps covered.',
    ]);
  });

  it('names the sets the day’s own lift took', () => {
    const cable = [lift(4, 'cable-lateral-raise', 5)];
    expect(says([pushdownFor('side-delts', 2, 4)], cable)[0]).toMatch(
      /^2 sets more of Cable Lateral Raise in place of Cable Triceps Pushdown: /,
    );
    expect(says([pushdownFor('side-delts', 1, 4)], cable)[0]).toMatch(
      /^A set more of Cable Lateral Raise in place of /,
    );
  });

  it('says nothing the plan no longer holds: another lift there, or the one that gave back in', () => {
    const places = [pushdownFor('side-delts', 3)];
    expect(says(places, [lift(3, 'cable-fly', 3)])).toEqual([]);
    expect(says(places, [raise, lift(6, PUSHDOWN, 3)])).toEqual([]);
    expect(placeLines(undefined, planOf([raise]).blocks, requireExercise)).toEqual([]);
    const stopped = lift(3, 'lateral-raise', 3, { stopped: { at: 1 } as never });
    expect(says(places, [stopped])).toEqual([]);
  });

  it('is read again from the plan as a change leaves it', () => {
    const plan = planOf([raise], [pushdownFor('side-delts', 3)]);
    const stale = physiqueMoveLine('Hammer Curl', 'Lat Pulldown', ['biceps'], 'lats');
    const lines = withPhysiqueLines(['Rests shortened.', stale], plan, requireExercise);
    expect(lines).toEqual([
      'Rests shortened.',
      ...placeLines(plan.places, plan.blocks, requireExercise),
    ]);
    expect(withPhysiqueLines(lines, planOf([lift(3, 'cable-fly', 3)]), requireExercise)).toEqual([
      'Rests shortened.',
    ]);
  });
});
