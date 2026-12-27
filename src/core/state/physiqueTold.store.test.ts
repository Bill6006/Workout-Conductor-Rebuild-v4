import { describe, expect, it } from 'vitest';
import { getExercise } from '../../catalog/exercises/catalog';
import { MUSCLE_IDS, type MuscleId } from '../../catalog/muscles/muscles';
import { physiqueEmphasis } from '../../engine/volume/physique';
import { labelsToday, physiqueChange, physiqueDayLine } from '../../engine/workout/physiqueDay';
import { priorityLine } from '../../engine/workout/todaysPriorities';
import { allEntries } from '../../engine/workout/types';
import { lifter, plannedWeeks, type PlannedDay } from '../../test/physiqueWeeks';
import { createTestStore } from '../../test/testStore';
import { createDefaultLocations } from '../validation/location';
import type { UserProfile } from '../validation/profile';

/**
 * What the app says a Physique Goal did to today, beside what a switch to Balanced really gives
 * (docs/research/physique-clarity.md). It was read beside a day with no physique in its past: after a
 * week of the V-taper, 125 of 2,016 days said something the switch did not do. Synthetic data only.
 */

type Physique = NonNullable<UserProfile['physique']>;
const BALANCED: Physique = { goal: 'balanced' };
const GOALS: Physique[] = [
  { goal: 'v-taper' },
  { goal: 'upper-body' },
  { goal: 'lower-body' },
  { goal: 'custom', emphasis: ['rear-delts', 'calves'] },
];

/** A fifth week after four of a goal: Monday, Tuesday, Thursday and Friday, each with the log before. */
const weeksOf = (physique: Physique) => plannedWeeks(lifter({ physique }), 5).days.slice(-4);

async function onDay({ now, before }: PlannedDay, physique: Physique, own = lifter()) {
  const { store } = createTestStore({ now: () => now, minOverlayMs: 0 });
  await store.hydrate();
  await store.completeOnboarding(
    { ...own, physique },
    createDefaultLocations({ gymAccess: true }, now),
  );
  const db = await store.getDatabase();
  for (const workout of before) await db.put('workouts', workout);
  await store.hydrate();
  return store;
}
type Store = Awaited<ReturnType<typeof onDay>>;
const session = (store: Store) => store.getSnapshot().session!;
const profileOf = (store: Store) => store.getSnapshot().profile!;
const emphasisOf = (store: Store) => physiqueEmphasis(profileOf(store));
const choose = (store: Store, physique: Physique) =>
  store.saveProfile({ ...profileOf(store), physique });
const lineOf = (store: Store) => physiqueDayLine(session(store).workout, emphasisOf(store));
const headline = (store: Store) => session(store).lastSummary?.headline;
const lifts = (store: Store) =>
  allEntries(session(store).workout.blocks).map((entry) => ({
    entry,
    exercise: getExercise(entry.exerciseId)!,
    sets: entry.sets.filter((set) => set.kind === 'working').length,
  }));
const named = (store: Store) => lifts(store).map(({ exercise, sets }) => `${exercise.id} x${sets}`);
const find = (store: Store, id: string) =>
  lifts(store).find(({ exercise }) => exercise.id === id)?.entry;

/** Each muscle's sets of its own in one day over another's. */
function between(is: Store, other: Store): [MuscleId, number][] {
  const direct = (store: Store, muscle: MuscleId) =>
    lifts(store)
      .filter(({ exercise }) => exercise.primaryMuscles.includes(muscle))
      .reduce((sum, { sets }) => sum + sets, 0);
  return MUSCLE_IDS.flatMap((muscle) => {
    const more = direct(is, muscle) - direct(other, muscle);
    return more === 0 ? [] : [[muscle, more]];
  });
}

/** The line and the day hold together, beside the same day on Balanced. */
function agrees(store: Store, balanced: Store) {
  const emphasis = emphasisOf(store);
  // "Why this workout" names the muscles the labels do.
  const { blocks, explanation } = session(store).workout;
  expect(explanation.reasons).toContain(
    priorityLine(labelsToday(session(store).workout, emphasis), blocks),
  );
  const change = physiqueChange(session(store).workout, emphasis);
  const line = lineOf(store);
  const differs = between(store, balanced);
  const more = differs.filter(([muscle, sets]) => sets > 0 && (emphasis[muscle] ?? 0) > 0);
  if (change) {
    const said = [
      ...change.more.map(({ muscle, sets }) => [muscle, sets]),
      ...change.fewer.map(({ muscle, sets }) => [muscle, -sets]),
    ];
    const fewer = differs.filter(([, sets]) => sets < 0);
    expect(new Map(said as [MuscleId, number][]), line).toEqual(new Map([...more, ...fewer]));
  } else {
    expect(more, line).toEqual([]);
    if (line.startsWith('No change')) expect(named(store), line).toEqual(named(balanced));
    else expect(line).toMatch(/^No sets added: .+\.$/);
    expect(labelsToday(session(store).workout, emphasis)).toEqual(
      session(store).workout.ownPriorities,
    );
  }
  return line;
}

describe('what today is told of a goal, beside a switch to Balanced', () => {
  it.each(GOALS)('is what the switch does, after four weeks of $goal', async (before) => {
    const lines: string[] = [];
    for (const day of weeksOf(before)) {
      const balanced = await onDay(day, BALANCED);
      for (const physique of GOALS) {
        const store = await onDay(day, physique);
        lines.push(agrees(store, balanced));
        // Chosen today, it is the same day and the same words.
        const chosen = await onDay(day, BALANCED);
        await choose(chosen, physique);
        expect(lineOf(chosen)).toBe(lines.at(-1));
      }
    }
    expect(lines.some((line) => line.startsWith('+'))).toBe(true);
    expect(lines.some((line) => line.startsWith('No change: '))).toBe(true);
  });

  it('is read beside the days before as they were trained, not as the goals had them', async () => {
    const day = plannedWeeks(lifter({ physique: { goal: 'v-taper' } }), 4).days.at(-1)!;
    const store = await onDay(day, { goal: 'v-taper' });
    expect(agrees(store, await onDay(day, BALANCED))).toBe(
      '+2 sets for side delts, +1 for upper chest, −3 for triceps, −1 for biceps.',
    );
  });

  it('says so where their own goals ask as much of the day, by what the goal had done before', async () => {
    const own = lifter();
    const five: UserProfile = {
      ...own,
      schedule: {
        ...own.schedule,
        availableDays: ['mon', 'tue', 'wed', 'thu', 'fri'],
        weeklyFrequency: 5,
      },
    };
    const custom: Physique = { goal: 'custom', emphasis: ['chest', 'forearms'] };
    const day = plannedWeeks({ ...five, physique: custom }, 2).days.at(-3)!;
    const store = await onDay(day, custom, five);
    expect(agrees(store, await onDay(day, BALANCED, five))).toBe(
      'No change: your own goals ask the same today.',
    );
  });
});

describe('what it says after a change of the lifter’s own', () => {
  /** The Friday after four weeks of the V-taper: its raise has the pushdown's place, and a curl's set. */
  const friday = weeksOf({ goal: 'v-taper' })[3]!;
  const taper: Physique = { goal: 'v-taper' };
  const change = async (
    store: Store,
    type: 'sets' | 'skip',
    id: string,
    workingDelta: 1 | -1 = -1,
  ) =>
    void (await store.recalibrate(
      type === 'sets'
        ? { type, entryId: find(store, id)!.id, workingDelta }
        : { type, entryId: find(store, id)!.id },
    ));

  it('counts a set they take off as the goal’s, and says so once they have left it all out', async () => {
    const store = await onDay(friday, taper);
    expect(lineOf(store)).toBe('+2 sets for side delts, −3 for triceps, −1 for biceps.');
    await change(store, 'sets', 'lateral-raise');
    expect(lineOf(store)).toBe('+1 set for side delts, −3 for triceps, −1 for biceps.');
    await change(store, 'skip', 'lateral-raise');
    expect(lineOf(store)).toBe('−3 sets for triceps, −1 for biceps: you left out what it added.');
    expect(labelsToday(session(store).workout, emphasisOf(store))).toEqual(
      session(store).workout.ownPriorities,
    );
  });

  it('says the day was planned again where the goal changed nothing but their own change went', async () => {
    const [legs] = weeksOf(taper);
    const store = await onDay(legs!, BALANCED);
    const own = named(store);
    await change(store, 'sets', 'ab-wheel-rollout');
    expect(named(store)).not.toEqual(own);
    await choose(store, taper);
    expect(named(store)).toEqual(own);
    expect(lineOf(store)).toBe('No change: leg and core sets stay.');
    expect(headline(store)).toBe(
      'Physique goal saved. It changes nothing today, but the day was planned again: 1 set added.',
    );
  });

  it('says a set moved where one came off a lift for another', async () => {
    const day = weeksOf({ goal: 'upper-body' })[3]!;
    const store = await onDay(day, BALANCED);
    await choose(store, { goal: 'upper-body' });
    expect(lineOf(store)).toBe('+1 set for chest, −1 for triceps.');
    expect(headline(store)).toBe('Physique goal saved. Today’s workout: 1 set moved.');
  });

  it('says a day put back is from before the goal, one planned with none too', async () => {
    const store = await onDay(friday, BALANCED);
    await choose(store, taper);
    await store.undoRecalibration();
    expect(profileOf(store).physique).toEqual(taper);
    expect(lineOf(store)).toBe('No change: it was planned before you chose this goal.');
  });

  it.each([
    [BALANCED, 'lateral-raise', '+4 sets for side delts, −2 for biceps, −2 for triceps.'],
    [taper, 'incline-dumbbell-press', '+2 sets for upper chest, −2 for triceps.'],
  ] as const)(
    'still tells of a lift the goal brought in, kept and its count set, after $goal',
    async (before, id, line) => {
      // It has the pushdown's place. A count set by hand is the lifter's own under any goal, and the
      // lift stands there for the goal all the same.
      const day = plannedWeeks(lifter({ physique: before }), 3).days.at(-1)!;
      const store = await onDay(day, taper);
      const balanced = await onDay(day, BALANCED);
      expect(find(balanced, id)).toBeUndefined();
      await store.recalibrate({ type: 'pin', entryId: find(store, id)!.id, pinned: true });
      await change(store, 'sets', id);
      for (const one of [store, balanced]) await one.recalibrate({ type: 'duration', choice: 45 });
      expect(agrees(store, balanced)).toBe(line);
    },
  );

  it('says a lift has its set back once they leave out the one it went to', async () => {
    const store = await onDay(weeksOf(BALANCED)[3]!, { goal: 'upper-body' });
    expect(lineOf(store)).toBe(
      '+2 sets for chest, +2 for side delts, −3 for triceps, −1 for biceps.',
    );
    await change(store, 'skip', 'cable-fly');
    expect(lineOf(store)).toBe('+2 sets for side delts, −3 for triceps.');
  });
});

describe('a goal chosen once the workout is under way', () => {
  /** A day begun with one goal, its first set logged, and another chosen. */
  const begunOn = async (day: PlannedDay, first: Physique, then: Physique) => {
    const store = await onDay(day, first);
    store.startWorkout();
    const { id, sets } = lifts(store)[0]!.entry;
    await store.logSet(id, sets[0]!.index, {
      weight: sets[0]!.targetWeight ?? 20,
      reps: sets[0]!.targetReps[0],
      rir: 2,
    });
    await choose(store, then);
    return store;
  };

  it.each(GOALS)('is told beside the same switch to Balanced, begun with $goal', async (first) => {
    for (const day of weeksOf({ goal: 'v-taper' })) {
      const balanced = await begunOn(day, first, BALANCED);
      for (const physique of GOALS.filter((goal) => goal !== first)) {
        const store = await begunOn(day, first, physique);
        const line = agrees(store, balanced);
        if (!line.startsWith('+')) expect(line).toMatch(/: this workout is already under way\.$/);
        // The need it carries is the one it was begun with, and what that goal asked of it.
        const { carry, carryAsked } = session(store).constraints;
        expect(session(balanced).constraints).toMatchObject({ carry, carryAsked });
        expect(carryAsked).not.toEqual({});
      }
    }
  });

  it('takes from what the goals’ own plan has, which owes nothing to the goal before', async () => {
    // Asked twice over what the goal before had asked, the goals' plan put a set on another lift, and
    // the V-taper then took one from the chest.
    const day = plannedWeeks(lifter({ physique: { goal: 'v-taper' } }), 3).days.at(-3)!;
    const [first, then]: Physique[] = [{ goal: 'upper-body' }, { goal: 'v-taper' }];
    const store = await begunOn(day, first!, then!);
    expect(agrees(store, await begunOn(day, first!, BALANCED))).toBe(
      '+2 sets for side delts, −3 for triceps, −1 for biceps, −1 for forearms.',
    );
  });

  it('says so in the headline where the goal asks the same of it', async () => {
    const day = plannedWeeks(lifter({ physique: BALANCED }), 3).days.at(-4)!;
    const custom: Physique = { goal: 'custom', emphasis: ['rear-delts', 'calves'] };
    const store = await begunOn(day, custom, { goal: 'upper-body' });
    expect(lineOf(store)).toBe('+2 sets for rear delts, +2 for upper back.');
    expect(headline(store)).toBe(
      'Physique goal saved. Today’s workout stays the same: it is already under way.',
    );
  });

  it('keeps what the need was read for through its Undo, for the next change', async () => {
    const [, pull] = weeksOf({ goal: 'v-taper' });
    const store = await onDay(pull!, { goal: 'lower-body' });
    store.startWorkout();
    await choose(store, { goal: 'v-taper' });
    const { carryAsked } = session(store).constraints;
    expect(carryAsked).toEqual({ quads: 3, hamstrings: 3, glutes: 3, calves: 1 });
    await store.undoRecalibration();
    expect(session(store).constraints.carryAsked).toEqual(carryAsked);
    expect(lineOf(store)).toBe('No change: it was planned before you chose this goal.');
    await store.recalibrate({ type: 'duration', choice: 45 });
    expect(session(store).constraints.carryAsked).toEqual(carryAsked);
    // It is the first one's, however many follow.
    await choose(store, { goal: 'upper-body' });
    expect(session(store).constraints.carryAsked).toEqual(carryAsked);
    await choose(store, { goal: 'v-taper' });
    expect(session(store).constraints.carryAsked).toEqual(carryAsked);
    expect(lineOf(store)).toMatch(/^No (change|sets added): this workout is already under way\.$/);
  });
});
