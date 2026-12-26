import { describe, expect, it } from 'vitest';
import { EXERCISES, requireExercise } from '../../catalog/exercises/catalog';
import { createDefaultLocations } from '../../core/validation/location';
import { createDefaultProfile } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { RECORD_NOW, record } from '../../test/records';
import {
  allEntries,
  givenOn,
  markGiven,
  withoutStops,
  type GeneratedWorkout,
  type WorkoutEntry,
} from '../workout/types';
import { generateWorkout } from '../workoutGenerator/generate';
import {
  coachSetWaits,
  emptyCompleted,
  emptyConstraints,
  recalibrate,
  withCoachSet,
} from './recalibrate';
import type { RecalibrationTrigger } from './types';

/**
 * The sets asked for on a lift apart from the week (docs/research/adaptive-learning.md) through a change
 * by hand: one taken off, the lift swapped for another, and a coach's card for the day. A 90-minute push
 * day; its lateral raise holds five sets: three of its own, one of the week's and one its lifter keeps
 * adding, which the curl gave. Synthetic data only.
 */

const base = createDefaultProfile(RECORD_NOW);
const profile = { ...base, schedule: { ...base.schedule, typicalDurationMinutes: 90 } };
const [, gym] = createDefaultLocations({ gymAccess: true }, RECORD_NOW);
const RAISE = 'lateral-raise';
const CURL = 'ez-bar-curl';
const PUSHDOWN = 'cable-triceps-pushdown';
const OTHER = 'cable-lateral-raise';
const BENCH = 'barbell-bench-press';

const working = (entry: WorkoutEntry) => entry.sets.filter((set) => set.kind === 'working').length;
const lift = (workout: GeneratedWorkout, id: string): WorkoutEntry => {
  const found = allEntries(workout.blocks).find((entry) => entry.exerciseId === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
};

function pushDay(duration: 'default' | 45 = 'default', history: WorkoutRecord[] = []) {
  return generateWorkout({
    profile,
    location: gym!,
    history,
    now: RECORD_NOW,
    duration,
    constraints: { templateId: 'push-arms' },
  });
}

const givesTo = (giver: WorkoutEntry, taker: WorkoutEntry, by?: 'own') => {
  const last = giver.sets.filter((set) => set.kind === 'working').at(-1);
  giver.sets = giver.sets.filter((set) => set !== last);
  giver.gave = { to: taker.id, for: 'side-delts', ...(by ? { by } : {}) };
  taker.carriedFrom = [...(taker.carriedFrom ?? []), giver.id];
};

/** The day's raise at five sets, one of them its lifter's, from the curl; the week's, from the pushdown. */
function asked(): GeneratedWorkout {
  const workout = pushDay();
  const raise = lift(workout, RAISE);
  const like = raise.sets.filter((set) => set.kind === 'working').slice(0, 3);
  const all = [...like, like[2]!, like[2]!];
  raise.sets = all.map((set, index) => ({ ...set, index }));
  raise.carriedFor = ['side-delts'];
  markGiven(raise, { own: 1, coach: 0, week: 1 });
  // The lifter's first, so a set told apart by its place alone would be the wrong one.
  givesTo(lift(workout, CURL), raise, 'own');
  givesTo(lift(workout, PUSHDOWN), raise);
  return workout;
}

function request(workout: GeneratedWorkout, history: WorkoutRecord[] = []) {
  return {
    workout,
    completed: emptyCompleted(),
    lockedEntryIds: [],
    currentEntryId: null,
    duration: 'default' as const,
    profile,
    location: gym!,
    loading: { missingPlates: [] },
    history,
    constraints: emptyConstraints(),
    reason: 'test',
    timestamp: RECORD_NOW,
  };
}
const after = (workout: GeneratedWorkout, ...triggers: RecalibrationTrigger[]) =>
  triggers.reduce((from, trigger) => {
    const result = recalibrate({ ...request(from), trigger });
    if (!result.ok) throw new Error(result.error);
    return result.workout;
  }, workout);

describe('a set its lifter keeps adding, taken off', () => {
  it('goes with its line and the link to the lift that gave it, the week’s set staying with its own', () => {
    const day = asked();
    const raise = lift(day, RAISE);
    expect(working(raise)).toBe(5);
    const less = after(day, { type: 'sets', entryId: raise.id, workingDelta: -1 });
    const now = lift(less, RAISE);
    expect(givenOn(now)).toEqual({ own: 0, coach: 0, week: 1 });
    // The pushdown's is the week's and stays; the curl's was the lifter's, and its line goes with it.
    expect(now.carriedFrom).toEqual([lift(day, PUSHDOWN).id]);
    expect(lift(less, PUSHDOWN).gave).toMatchObject({ to: raise.id });
    expect(lift(less, CURL).gave).toBeUndefined();
    expect(less.explanation.fittingSteps.join(' ')).not.toMatch(/you keep adding/i);
    // The next one off is the week's.
    const least = after(less, { type: 'sets', entryId: raise.id, workingDelta: -1 });
    expect(lift(least, RAISE).carriedFrom).toBeUndefined();
    expect(lift(least, PUSHDOWN).gave).toBeUndefined();
  });
});

describe('a lift with sets asked for on it, swapped', () => {
  const swap = (workout: GeneratedWorkout): RecalibrationTrigger => ({
    type: 'replace',
    entryId: lift(workout, RAISE).id,
    exerciseId: OTHER,
  });

  it('hands on its own sets and the week’s; the one asked for goes home', () => {
    const day = asked();
    const swapped = after(day, swap(day));
    const came = lift(swapped, OTHER);
    expect(working(came)).toBe(4);
    expect(givenOn(came)).toEqual({ own: 0, coach: 0, week: 1 });
    expect(came.carriedFrom).toEqual([lift(day, PUSHDOWN).id]);
    // The curl has its set back, and says no more of it.
    expect(working(lift(swapped, CURL))).toBe(working(lift(day, CURL)) + 1);
    expect(lift(swapped, CURL).gave).toBeUndefined();
    expect(working(lift(swapped, PUSHDOWN))).toBe(working(lift(day, PUSHDOWN)));
  });

  it('hands on as many as set by hand', () => {
    const day = asked();
    const more = after(day, { type: 'sets', entryId: lift(day, RAISE).id, workingDelta: 1 });
    expect(working(lift(more, RAISE))).toBe(6);
    const came = lift(after(more, swap(more)), OTHER);
    expect(working(came)).toBe(6);
    expect(givenOn(came).own).toBe(0);
  });

  it('hands on one where the one asked for is all it has left', () => {
    const day = asked();
    const raise = lift(day, RAISE);
    raise.sets = raise.sets.slice(0, 1);
    markGiven(raise, { own: 1, coach: 0, week: 0 });
    raise.carriedFrom = [lift(day, CURL).id];
    delete lift(day, PUSHDOWN).gave;
    const came = lift(after(day, swap(day)), OTHER);
    expect(working(came)).toBe(1);
    expect(givenOn(came).own).toBe(0);
  });

  it('comes in at the plan without it under an ease the lift keeps, by the ease’s own sets', () => {
    const day = asked();
    const raise = lift(day, RAISE);
    const plan = raise.sets;
    raise.eased = {
      exerciseId: RAISE,
      sets: plan,
      carried: raise.carried,
      carriedFor: raise.carriedFor,
      asks: raise.asks,
      kept: true,
    };
    raise.sets = plan.slice(0, 2);
    markGiven(raise, { own: 0, coach: 0, week: 0 });
    delete raise.carriedFrom;
    for (const id of [CURL, PUSHDOWN]) delete lift(day, id).gave;
    const came = lift(after(day, swap(day)), OTHER);
    expect(working(came)).toBe(2);
    // Of the plan's five, the lifter's own stays with the raise: four, one of them the week's.
    expect(came.eased?.sets?.filter((set) => set.kind === 'working')).toHaveLength(4);
    expect(came.eased).toMatchObject({ carried: 1, kept: true });
    expect(came.eased?.asks).toBeUndefined();
  });
});

describe('a lift under way with sets asked for on it, stopped for another', () => {
  /** The change with so many of the raise's working sets logged, the first of them. */
  const begun = (
    workout: GeneratedWorkout,
    count: number,
    trigger: RecalibrationTrigger,
    location = gym!,
    constraints = emptyConstraints(),
    id = RAISE,
  ) => {
    const raise = lift(workout, id);
    const sets = raise.sets
      .filter((set) => set.kind === 'working')
      .slice(0, count)
      .map((set) => ({
        entryId: raise.id,
        exerciseId: id,
        setIndex: set.index,
        kind: 'working' as const,
        reps: 12,
        weight: 15,
        rir: 2,
        completedAt: RECORD_NOW,
      }));
    const completed = {
      ...emptyCompleted(),
      startedAt: RECORD_NOW,
      currentEntryId: raise.id,
      sets,
    };
    const at = { ...request(workout), completed, location, constraints };
    const result = recalibrate({ ...at, trigger });
    if (!result.ok) throw new Error(result.error);
    return result.workout;
  };
  const swapped = (workout: GeneratedWorkout, count: number) =>
    begun(workout, count, {
      type: 'replace',
      entryId: lift(workout, RAISE).id,
      exerciseId: OTHER,
    });
  /** The raise's sets as they stand, those asked for from the session's spare minutes: no lift gave them. */
  const fromSpare = (sets: number, given: { own: number; coach: number; week: number }) => {
    const day = asked();
    const raise = lift(day, RAISE);
    raise.sets = raise.sets.slice(0, sets);
    markGiven(raise, given);
    delete lift(day, CURL).gave;
    raise.carriedFrom = given.week > 0 ? [lift(day, PUSHDOWN).id] : [];
    if (given.week === 0) delete lift(day, PUSHDOWN).gave;
    return day;
  };

  it('owes the sets of its own still to come: none asked for on it, none moved to it', () => {
    const day = asked();
    const left = swapped(day, 1);
    expect(lift(left, RAISE).stopped).toMatchObject({ owed: 2, moved: 1 });
    expect(working(lift(left, OTHER))).toBe(2);
    // The curl and the pushdown each have theirs back.
    for (const id of [CURL, PUSHDOWN]) {
      expect(working(lift(left, id))).toBe(working(lift(day, id)) + 1);
      expect(lift(left, id).gave).toBeUndefined();
    }
  });

  it('gives the curl its set back, and hands on the week’s that no lift gave', () => {
    const day = asked();
    delete lift(day, PUSHDOWN).gave;
    lift(day, RAISE).carriedFrom = [lift(day, CURL).id];
    const left = swapped(day, 3);
    expect(lift(left, RAISE).stopped).toMatchObject({ owed: 1 });
    expect(givenOn(lift(left, RAISE))).toEqual({ own: 0, coach: 0, week: 1 });
    expect(working(lift(left, CURL))).toBe(working(lift(day, CURL)) + 1);
    expect(lift(left, CURL).gave).toBeUndefined();
  });

  it('where no lift gave it either: its lifter’s own, a coach’s, and beside one that was moved', () => {
    for (const [sets, given] of [
      [4, { own: 1, coach: 0, week: 0 }],
      [4, { own: 0, coach: 1, week: 0 }],
      [5, { own: 1, coach: 0, week: 1 }],
      [5, { own: 0, coach: 1, week: 1 }],
    ] as const) {
      const day = fromSpare(sets, given);
      const left = swapped(day, 1);
      expect(working(lift(left, OTHER)), JSON.stringify(given)).toBe(2);
      expect(lift(left, RAISE).stopped?.owed).toBe(2);
      expect(working(lift(left, CURL))).toBe(working(lift(day, CURL)));
      expect(working(lift(left, PUSHDOWN))).toBe(working(lift(day, PUSHDOWN)) + given.week);
      expect(lift(left, PUSHDOWN).gave).toBeUndefined();
    }
  });

  it('owes the same at a place without its weights, the week’s set that no lift gave with them', () => {
    const place = { ...gym!, equipment: gym!.equipment.filter((id) => !id.endsWith('dumbbells')) };
    const there = (day: GeneratedWorkout) => begun(day, 1, { type: 'location' }, place);
    const moved = there(asked());
    expect(lift(moved, RAISE).stopped).toMatchObject({ owed: 2, moved: 1 });
    // The one from the curl is its lifter's still, though the curl is not kept: the week's goes on.
    const day = asked();
    delete lift(day, PUSHDOWN).gave;
    lift(day, RAISE).carriedFrom = [lift(day, CURL).id];
    const left = there(day);
    expect(lift(left, RAISE).stopped).toMatchObject({ owed: 3 });
    expect(lift(left, RAISE).stopped?.moved).toBeUndefined();
    const inFor = allEntries(left.blocks).filter(
      (entry) => entry.slot === lift(day, RAISE).slot && entry.exerciseId !== RAISE,
    );
    expect(inFor.map(working)).toEqual([3]);
  });

  it('hands on the last one asked for: a swap brings its lift in', () => {
    for (const given of [
      { own: 1, coach: 0, week: 0 },
      { own: 0, coach: 1, week: 0 },
    ]) {
      const left = swapped(fromSpare(4, given), 3);
      expect(lift(left, RAISE).stopped, JSON.stringify(given)).toMatchObject({ owed: 1 });
      expect(working(lift(left, OTHER))).toBe(1);
    }
    // One another lift gave is done there, and not on that lift as well.
    const day = asked();
    const left = swapped(day, 4);
    expect(working(lift(left, OTHER))).toBe(1);
    expect(working(lift(left, CURL))).toBe(working(lift(day, CURL)));
  });

  it('goes home where the lift stops with nothing in for it', () => {
    const day = asked();
    const inPlan = allEntries(day.blocks).map((entry) => entry.exerciseId);
    const others = EXERCISES.map(({ id }) => id).filter((id) => !inPlan.includes(id));
    const none = { ...emptyConstraints(), avoidExerciseIds: others };
    const pain = { type: 'uncomfortable', entryId: lift(day, RAISE).id } as const;
    const stopped = begun(day, 4, pain, gym, none);
    expect(lift(stopped, RAISE).stopped).toMatchObject({ owed: 0 });
    expect(allEntries(stopped.blocks)).toHaveLength(allEntries(day.blocks).length);
    expect(givenOn(lift(stopped, RAISE))).toEqual({ own: 0, coach: 0, week: 1 });
    expect(working(lift(stopped, CURL))).toBe(working(lift(day, CURL)) + 1);
    expect(lift(stopped, CURL).gave).toBeUndefined();
  });

  it('is none of the week’s, in the plan’s line and on a saved copy', () => {
    const line = (workout: GeneratedWorkout) =>
      workout.explanation.reasons.filter((one) => one.startsWith('This week is short of the '));
    const said = [
      'This week is short of the side delts: a set more for it, in the room 90 min leaves.',
    ];
    // Each lift in a row of its own: a copy lays the stopped one's sets on what came in for it.
    const apart = (workout: GeneratedWorkout) => {
      workout.blocks = workout.blocks.flatMap((block) =>
        block.entries.map((entry, at) => ({
          ...block,
          id: `${block.id}-${at}`,
          kind: 'straight' as const,
          entries: [entry],
        })),
      );
      return workout;
    };
    const left = swapped(apart(asked()), 4);
    expect(line(left)).toEqual(said);
    const copy = lift(withoutStops(left), OTHER);
    expect(working(copy)).toBe(5);
    expect(givenOn(copy)).toEqual({ own: 0, coach: 0, week: 1 });
    // The week's for a muscle the lift swapped in does not train is done, and said still.
    const HAMMER = 'hammer-curl';
    const arms = apart(fromSpare(5, { own: 1, coach: 0, week: 1 }));
    Object.assign(lift(arms, RAISE), { exerciseId: HAMMER, carriedFor: ['forearms'] });
    const swap = {
      type: 'replace',
      entryId: lift(arms, HAMMER).id,
      exerciseId: 'cable-curl',
    } as const;
    const curls = begun(arms, 4, swap, gym, emptyConstraints(), HAMMER);
    expect(working(lift(curls, 'cable-curl'))).toBe(1);
    expect(line(curls)).toEqual([
      'This week is short of the forearms: a set more for it, in the room 90 min leaves.',
    ]);
    // With none from the week, none is marked as its.
    for (const given of [
      { own: 1, coach: 0, week: 0 },
      { own: 0, coach: 1, week: 0 },
    ]) {
      const alone = swapped(apart(fromSpare(4, given)), 3);
      expect(line(alone)).toEqual([]);
      const saved = lift(withoutStops(alone), OTHER);
      expect(working(saved)).toBe(4);
      expect(saved.carried).toBeUndefined();
    }
  });

  it('hands on as many as set by hand', () => {
    const day = fromSpare(4, { own: 1, coach: 0, week: 0 });
    const more = after(day, { type: 'sets', entryId: lift(day, RAISE).id, workingDelta: 1 });
    expect(working(lift(swapped(more, 1), OTHER))).toBe(4);
  });

  it('is picked up again for the sets of its own that stood in for it still owes', () => {
    const raise = lift(asked(), RAISE).id;
    const away = swapped(fromSpare(4, { own: 1, coach: 0, week: 0 }), 1);
    const other = lift(away, OTHER);
    // Its lifter keeps adding one to that lift too, as a day built again has it.
    const last = other.sets.at(-1)!;
    other.sets = [...other.sets, { ...last, index: last.index + 1 }];
    markGiven(other, { own: 1, coach: 0, week: 0 });
    const back = begun(away, 1, { type: 'replace', entryId: other.id, exerciseId: RAISE });
    expect(lift(back, RAISE).id).toBe(raise);
    // One done and two to come, its own three.
    expect(working(lift(back, RAISE))).toBe(3);
  });

  it('keeps its lifter’s own through a hard start, where the set that went home was the week’s', () => {
    const day = fromSpare(5, { own: 1, coach: 0, week: 1 });
    const start: RecalibrationTrigger = { type: 'bad-start', low: true, lifts: [BENCH] };
    const eased = lift(after(day, start), RAISE);
    expect(eased.carriedFrom).toBeUndefined();
    expect(eased.eased?.asks ?? eased.asks).toEqual({ own: 1 });
    expect(eased.eased?.carried ?? eased.carried).toBe(1);
    // Where a lift gave its own too, both go home.
    const both = after(asked(), start);
    const raise = lift(both, RAISE);
    expect(raise.carriedFrom).toBeUndefined();
    expect(raise.eased?.carried ?? raise.carried ?? 0).toBe(0);
    for (const id of [CURL, PUSHDOWN]) expect(lift(both, id).gave).toBeUndefined();
  });
});

describe('a coach’s card for the day', () => {
  const card = { card: true } as const;

  it('leaves no mark of a setting of the lifter’s own, for sets or a range', () => {
    const day = pushDay();
    const { id } = lift(day, RAISE);
    const count = working(lift(day, RAISE));
    const more = after(day, { type: 'sets', entryId: id, workingDelta: 1, ...card });
    expect(working(lift(more, RAISE))).toBe(count + 1);
    expect(lift(more, RAISE).manual).toEqual({ sets: true });
    const range = after(day, { type: 'rep-range', entryId: id, reps: [8, 10], ...card });
    expect(lift(range, RAISE).manual).toEqual({ reps: true });
    const both = after(day, {
      type: 'rep-range',
      entryId: id,
      reps: [8, 10],
      workingDelta: 1,
      ...card,
    });
    expect(working(lift(both, RAISE))).toBe(count + 1);
    expect(lift(both, RAISE).manual).toEqual({ reps: true, sets: true });
    // Tapped by the lifter, each is read against what the plan showed.
    const own = after(day, { type: 'sets', entryId: id, workingDelta: 1 });
    expect(lift(own, RAISE).manual?.from).toMatchObject({ sets: count });
  });

  it('counts as shown to what the lifter changes by hand, before it or after', () => {
    const day = pushDay();
    const { id } = lift(day, RAISE);
    const count = working(lift(day, RAISE));
    const add: RecalibrationTrigger = { type: 'sets', entryId: id, workingDelta: 1 };
    const range = (low: number, high: number): RecalibrationTrigger => ({
      type: 'rep-range',
      entryId: id,
      reps: [low, high],
    });
    // One theirs and one the card's, in either order: shown one under what it has.
    for (const triggers of [
      [add, { ...add, ...card }],
      [{ ...add, ...card }, add],
    ]) {
      const both = lift(after(day, ...triggers), RAISE);
      expect(working(both)).toBe(count + 2);
      expect(both.manual?.from?.sets).toBe(count + 1);
    }
    // Their range, then the card's: the day says nothing of theirs. After the card's, theirs is read.
    const [gone, theirs] = [
      after(day, range(6, 8), { ...range(8, 10), ...card } as RecalibrationTrigger),
      after(day, { ...range(8, 10), ...card } as RecalibrationTrigger, range(6, 8)),
    ];
    expect(lift(gone, RAISE).manual?.from?.reps).toBeUndefined();
    expect(lift(theirs, RAISE).manual?.from?.reps).toEqual([8, 10]);
  });
});

describe('a coach’s set more on a lift whose helpers have a full day', () => {
  /** The bench press's chest and triceps on the plan, a secondary's sets at half. */
  const setsFor = (workout: GeneratedWorkout, muscle: 'chest' | 'triceps') =>
    allEntries(workout.blocks).reduce((sum, entry) => {
      const { primaryMuscles, secondaryMuscles } = requireExercise(entry.exerciseId);
      const share = primaryMuscles.includes(muscle)
        ? 1
        : secondaryMuscles.includes(muscle)
          ? 0.5
          : 0;
      return sum + share * working(entry);
    }, 0);
  const history = [21, 14, 7].map((daysAgo) => record(daysAgo, BENCH, [[5, 185, 2]]));

  it('goes in by the muscle the lift leads with: the presses alone fill the triceps’ day', () => {
    const day = pushDay('default', history);
    expect(setsFor(day, 'triceps')).toBeGreaterThan(11);
    expect(setsFor(day, 'chest')).toBeLessThan(11);
    const { id } = lift(day, BENCH);
    const asks = { ...request(day, history), resets: null };
    expect(coachSetWaits(asks, id)).toBe(false);
    const more = withCoachSet(asks, id);
    expect(more && working(lift(more, BENCH))).toBe(working(lift(day, BENCH)) + 1);
    // With the chest at its most for one session, there is none.
    const fly = lift(day, 'cable-fly');
    const last = fly.sets.at(-1)!;
    while (setsFor(day, 'chest') < 11) fly.sets.push({ ...last, index: fly.sets.length + 9 });
    expect(withCoachSet(asks, id)).toBeNull();
  });
});
